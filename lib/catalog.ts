import { settings as defaultSettings } from "./seed";
import type { IconKey, Program, Settings, Therapist, Track } from "./types";
import { coalesce } from "./coalesce";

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
  title?: string | null; credentials?: Therapist["credentials"] | null;
}

/** Telas que montam juntas pedem o catálogo uma vez só. */
export const fetchCatalog = coalesce(loadCatalog);

async function loadCatalog(): Promise<Catalog | null> {
  const res = await fetch("/api/catalog", { cache: "no-store", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return null;
  const j = await res.json();
  const tr = { data: j.tr }, pr = { data: j.pr }, tp = { data: j.tp }, th = { data: j.th }, ho = { data: j.ho }, st = { data: j.st };
  if (!pr.data?.length) return null;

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
    title: t.title ?? "",
    credentials: t.credentials ?? [],
    weekdays: t.weekdays ?? [1, 2, 3, 4, 5],
    startHour: t.start_hour,
    endHour: t.end_hour,
    programIds: t.program_ids ? t.program_ids.map((id) => progSlug.get(id) ?? id) : "all",
  }));

  const settings = { ...defaultSettings } as Record<string, unknown>;
  (st.data as { key: string; value: unknown }[]).forEach((r) => (settings[r.key] = r.value));

  return { tracks, programs, therapists, holidays: (ho.data as { day: string }[]).map((h) => h.day), settings: settings as unknown as Settings };
}

/* ——————— Escritas do admin (o servidor só aceita quem tem papel admin) ——————— */
type Result = { ok: true } | { ok: false; error: string };
async function post(body: object): Promise<Result> {
  const r = await fetch("/api/catalog", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) return { ok: false, error: "Sem conexão." };
  if (r.ok) return { ok: true };
  return { ok: false, error: (await r.json().catch(() => ({}))).error ?? "Não foi possível salvar." };
}
export const writeProgram = (program: Program) => post({ op: "program", program });
export const writeTrack = (track: Track) => post({ op: "track", track });
export const writeSettings = (settings: Settings) => post({ op: "settings", settings });
export const writeTherapist = (therapist: Therapist) => post({ op: "therapist", therapist });
export const writeHolidays = (list: string[]) => post({ op: "holidays", list });
export const writeMeet = (email: string, meet: string) => post({ op: "meet_set", email, meet });
export async function readMeet(email: string): Promise<string> {
  const r = await fetch("/api/catalog", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "meet_get", email }) }).catch(() => null);
  return r?.ok ? ((await r.json()).meet as string) : "";
}
