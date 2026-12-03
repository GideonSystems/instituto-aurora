import { supabaseBrowser } from "./supabase/browser";
import { settings as defaultSettings, PUBLIC_SETTING_KEYS } from "./seed";
import type { IconKey, Program, Settings, Therapist, Track } from "./types";

/** No navegador, o id de trilha/programa é o slug (estável entre banco, URL e código). */
export interface Catalog {
  tracks: Track[];
  programs: Program[];
  therapists: Therapist[];
  holidays: string[];
  settings: Settings;
}

interface TrackRow { id: string; slug: string; name: string; summary: string; format: "individual" | "casal"; accent: string }
interface ProgramRow {
  id: string; slug: string; track_id: string; name: string; tagline: string; format: "individual" | "casal"; audience: string;
  objectives: string[] | null; promise: string; price_cents: number; max_installments: number; session_minutes: number;
  active: boolean; sort: number; icon: string; draft: boolean;
}
interface TemplateRow { program_id: string; no: number; theme: string; goal: string; task: string; material: string }
interface TherapistRow {
  short: string; name: string; email: string; bio: string; focus: string[] | null; weekdays: number[] | null;
  start_hour: number; end_hour: number; program_ids: string[] | null;
}

export async function fetchCatalog(): Promise<Catalog | null> {
  const sb = supabaseBrowser();
  const [tr, pr, tp, th, ho, st] = await Promise.all([
    sb.from("tracks").select("*").order("sort"),
    sb.from("programs").select("*").order("sort"),
    sb.from("program_sessions_template").select("*").order("no"),
    sb.from("therapists").select("*").order("name"),
    sb.from("holidays").select("day").order("day"),
    sb.from("settings").select("key, value"),
  ]);
  if (tr.error || pr.error || tp.error || th.error || ho.error || st.error || !pr.data?.length) return null;

  const trackRows = tr.data as TrackRow[];
  const progRows = pr.data as ProgramRow[];
  const tmplRows = tp.data as TemplateRow[];
  const thRows = th.data as TherapistRow[];
  const trackSlug = new Map(trackRows.map((t) => [t.id, t.slug]));
  const progSlug = new Map(progRows.map((p) => [p.id, p.slug]));

  const tracks: Track[] = trackRows.map((t) => ({
    id: t.slug,
    slug: t.slug,
    name: t.name,
    summary: t.summary,
    format: t.format,
    accent: t.accent,
  }));

  const programs: Program[] = progRows.map((p) => ({
    id: p.slug,
    slug: p.slug,
    trackId: trackSlug.get(p.track_id) ?? "",
    name: p.name,
    tagline: p.tagline,
    format: p.format,
    audience: p.audience,
    objectives: p.objectives ?? [],
    promise: p.promise,
    priceCents: p.price_cents,
    maxInstallments: p.max_installments,
    sessionMinutes: p.session_minutes,
    active: p.active,
    order: p.sort,
    icon: p.icon as IconKey,
    draft: p.draft,
    sessions: tmplRows
      .filter((s) => s.program_id === p.id)
      .map((s) => ({ no: s.no, theme: s.theme, goal: s.goal, task: s.task, material: s.material })),
  }));

  const therapists: Therapist[] = thRows.map((t) => ({
    id: String(t.short).toLowerCase(),
    name: t.name,
    short: t.short,
    email: t.email,
    bio: t.bio,
    focus: t.focus ?? [],
    weekdays: t.weekdays ?? [1, 2, 3, 4, 5],
    startHour: t.start_hour,
    endHour: t.end_hour,
    programIds: t.program_ids ? t.program_ids.map((id) => progSlug.get(id) ?? id) : "all",
  }));

  const settings = { ...defaultSettings } as Record<string, unknown>;
  (st.data as { key: string; value: unknown }[]).forEach((r) => (settings[r.key] = r.value));

  return { tracks, programs, therapists, holidays: (ho.data as { day: string }[]).map((h) => h.day), settings: settings as unknown as Settings };
}

/* ——————— Escritas do admin (a RLS só deixa passar quem tem papel admin) ——————— */
type Result = { ok: true } | { ok: false; error: string };
const fail = (e: { message: string } | null): Result => (e ? { ok: false, error: e.message } : { ok: true });

export async function writeProgram(p: Program): Promise<Result> {
  const sb = supabaseBrowser();
  const track = await sb.from("tracks").select("id").eq("slug", p.trackId).single();
  if (track.error) return fail(track.error);
  const up = await sb
    .from("programs")
    .upsert(
      {
        slug: p.slug,
        track_id: track.data.id,
        name: p.name,
        tagline: p.tagline,
        format: p.format,
        audience: p.audience,
        objectives: p.objectives,
        promise: p.promise,
        price_cents: p.priceCents,
        max_installments: p.maxInstallments,
        session_minutes: p.sessionMinutes,
        active: p.active,
        sort: p.order,
        icon: p.icon,
        draft: !!p.draft,
      },
      { onConflict: "slug" },
    )
    .select("id")
    .single();
  if (up.error) return fail(up.error);
  const rows = p.sessions.map((s) => ({ program_id: up.data.id, no: s.no, theme: s.theme, goal: s.goal, task: s.task, material: s.material }));
  const ss = await sb.from("program_sessions_template").upsert(rows, { onConflict: "program_id,no" });
  return fail(ss.error);
}

export async function writeSettings(s: Settings): Promise<Result> {
  const rows = Object.entries(s).map(([key, value]) => ({ key, value, is_public: PUBLIC_SETTING_KEYS.has(key) }));
  const r = await supabaseBrowser().from("settings").upsert(rows, { onConflict: "key" });
  return fail(r.error);
}

export async function writeTherapist(t: Therapist): Promise<Result> {
  const r = await supabaseBrowser()
    .from("therapists")
    .update({ name: t.name, bio: t.bio, focus: t.focus, weekdays: t.weekdays, start_hour: t.startHour, end_hour: t.endHour })
    .eq("email", t.email);
  return fail(r.error);
}

export async function writeHolidays(list: string[]): Promise<Result> {
  const sb = supabaseBrowser();
  const del = list.length
    ? await sb.from("holidays").delete().not("day", "in", `(${list.join(",")})`)
    : await sb.from("holidays").delete().gte("day", "1900-01-01");
  if (del.error) return fail(del.error);
  if (!list.length) return { ok: true };
  return fail((await sb.from("holidays").upsert(list.map((day) => ({ day })), { onConflict: "day" })).error);
}
