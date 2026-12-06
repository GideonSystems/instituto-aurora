/* eslint-disable @typescript-eslint/no-explicit-any -- linhas sem tipos gerados */
import { NextResponse } from "next/server";
import { db as getDb } from "@/lib/server/db";
import { getCtx } from "@/lib/server/ctx";
import { PUBLIC_SETTING_KEYS } from "@/lib/seed";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Catálogo público (programas ativos, psicanalistas, feriados, configurações públicas). Admin vê também o oculto. */
/* Só as colunas que a tela usa (nada de profile_id, created_at etc. indo para o navegador). */
const TRACK_COLS = "id, slug, name, summary, format, accent";
const PROG_COLS = "id, slug, track_id, name, tagline, format, audience, objectives, promise, price_cents, max_installments, session_minutes, active, sort, icon, draft";
const TMPL_COLS = "program_id, no, theme, goal, task, material";
const TH_COLS = "short, name, email, bio, focus, weekdays, start_hour, end_hour, program_ids, title, credentials";

/**
 * Cache do catálogo público na memória do servidor (30s): toda visita pede o catálogo, e ele quase nunca muda.
 * Qualquer escrita do admin limpa o cache na hora. O admin sempre lê direto do banco.
 */
const TTL = 30_000;
const g = globalThis as unknown as { __catalog?: { at: number; body: unknown } };

export async function GET() {
  const ctx = await getCtx().catch(() => null);
  const admin = ctx?.role === "admin";
  if (!admin && g.__catalog && Date.now() - g.__catalog.at < TTL) {
    return NextResponse.json(g.__catalog.body, { headers: { "Cache-Control": "no-store", "X-Cache": "HIT" } });
  }
  const db = getDb();
  const [tr, pr, tp, th, ho, st] = await Promise.all([
    db.from("tracks").select(TRACK_COLS).order("sort"),
    admin ? db.from("programs").select(PROG_COLS).order("sort") : db.from("programs").select(PROG_COLS).eq("active", true).order("sort"),
    db.from("program_sessions_template").select(TMPL_COLS).order("no"),
    admin ? db.from("therapists").select(TH_COLS).order("name") : db.from("therapists").select(TH_COLS).eq("active", true).order("name"),
    db.from("holidays").select("day").order("day"),
    admin ? db.from("settings").select("key, value") : db.from("settings").select("key, value").eq("is_public", true),
  ]);
  const err = [tr, pr, tp, th, ho, st].find((r) => r.error);
  if (err) return bad("Catálogo indisponível.", 500);
  const ids = new Set((pr.data ?? []).map((p) => p.id));
  const body = { tr: tr.data, pr: pr.data, tp: (tp.data ?? []).filter((t) => ids.has(t.program_id)), th: th.data, ho: ho.data, st: st.data };
  if (!admin) g.__catalog = { at: Date.now(), body };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store", "X-Cache": admin ? "BYPASS" : "MISS" } });
}

/** Escritas do admin: depois de cada uma, o catálogo público é relido do banco. */
export async function POST(req: Request) {
  try {
    return await write(req);
  } finally {
    g.__catalog = undefined;
  }
}

/** Escritas do admin e link do Meet. */
async function write(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return bad("Faça login para continuar.", 401);
  if (ctx.role !== "admin") return bad("Sem permissão.", 403);
  const b = (await req.json().catch(() => null)) as Record<string, any> | null;
  if (!b?.op) return bad("Requisição inválida.");
  const db = ctx.db;
  const fail = (e: { message: string } | null) => (e ? bad(e.message, 500) : NextResponse.json({ ok: true }));

  if (b.op === "program") {
    const p = b.program;
    const sessions = Array.isArray(p?.sessions) ? (p.sessions as any[]) : [];
    if (!sessions.length || sessions.length > 40) return bad("O programa precisa ter de 1 a 40 encontros.");
    if (!(Number(p.priceCents) >= 500)) return bad("O preço mínimo é R$ 5,00.");
    const track = await db.from("tracks").select("id").eq("slug", p.trackId).single();
    if (track.error) return fail(track.error);
    const up = await db.from("programs").upsert({
      slug: p.slug, track_id: track.data!.id, name: p.name, tagline: p.tagline, format: p.format, audience: p.audience,
      objectives: p.objectives, promise: p.promise, price_cents: p.priceCents, max_installments: p.maxInstallments,
      session_minutes: p.sessionMinutes, active: p.active, sort: p.order, icon: p.icon, draft: !!p.draft,
    }, { onConflict: "slug" }).select("id").single();
    if (up.error) return fail(up.error);
    const rows = sessions.map((s, i) => ({ program_id: up.data!.id, no: i + 1, theme: String(s.theme ?? ""), goal: String(s.goal ?? ""), task: String(s.task ?? ""), material: String(s.material ?? "") }));
    const saved = await db.from("program_sessions_template").upsert(rows, { onConflict: "program_id,no" });
    if (saved.error) return fail(saved.error);
    // Encontros removidos no painel saem do modelo da jornada.
    const del = await db.from("program_sessions_template").delete().eq("program_id", up.data!.id).gt("no", rows.length);
    if (del.error) return fail(del.error);
    await db.from("audit_log").insert({ actor: ctx.name, action: "programa_salvo", detail: `${p.name} · ${rows.length} encontros` });
    return NextResponse.json({ ok: true });
  }
  if (b.op === "track") {
    const t = b.track;
    const name = String(t?.name ?? "").trim();
    if (!name) return bad("Informe o nome da trilha.");
    const up = await db.from("tracks").update({ name, summary: String(t.summary ?? "").trim() }).eq("slug", String(t.slug));
    if (up.error) return fail(up.error);
    await db.from("audit_log").insert({ actor: ctx.name, action: "trilha_salva", detail: name });
    return NextResponse.json({ ok: true });
  }
  if (b.op === "settings") {
    const rows = Object.entries(b.settings as Record<string, unknown>).map(([key, value]) => ({ key, value, is_public: PUBLIC_SETTING_KEYS.has(key) }));
    return fail((await db.from("settings").upsert(rows, { onConflict: "key" })).error);
  }
  if (b.op === "therapist") {
    const t = b.therapist;
    return fail((await db.from("therapists").update({ name: t.name, bio: t.bio, focus: t.focus, ...(typeof t.title === "string" ? { title: t.title } : {}), weekdays: t.weekdays, start_hour: t.startHour, end_hour: t.endHour }).eq("email", t.email)).error);
  }
  if (b.op === "holidays") {
    const list = b.list as string[];
    const del = list.length ? await db.from("holidays").delete().not("day", "in", `(${list.join(",")})`) : await db.from("holidays").delete().gte("day", "1900-01-01");
    if (del.error) return fail(del.error);
    if (!list.length) return NextResponse.json({ ok: true });
    return fail((await db.from("holidays").upsert(list.map((day) => ({ day })), { onConflict: "day" })).error);
  }
  if (b.op === "meet_get" || b.op === "meet_set") {
    const th = await db.from("therapists").select("id").eq("email", String(b.email)).single();
    if (th.error) return fail(th.error);
    if (b.op === "meet_get") {
      const { data } = await db.from("therapist_private").select("meet_url").eq("therapist_id", th.data!.id).maybeSingle();
      return NextResponse.json({ meet: data?.meet_url ?? "" });
    }
    return fail((await db.from("therapist_private").upsert({ therapist_id: th.data!.id, meet_url: String(b.meet ?? "").trim() || null }, { onConflict: "therapist_id" })).error);
  }
  return bad("Operação desconhecida.");
}
