// Gera supabase/migrations/..._seed.sql a partir de lib/seed.ts (fonte única do catálogo inicial).
// Uso: npx tsx scripts/gen-seed-sql.ts
import { writeFileSync } from "node:fs";
import { holidays, programs, settings, therapists, tracks } from "../lib/seed";

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const arr = (a: string[]) => `array[${a.map(q).join(",")}]::text[]`;
const out: string[] = ["-- Gerado por scripts/gen-seed-sql.ts a partir de lib/seed.ts. Não edite à mão.\n"];

tracks.forEach((t, i) =>
  out.push(`insert into public.tracks (slug,name,summary,format,accent,sort) values (${q(t.slug)},${q(t.name)},${q(t.summary)},${q(t.format)},${q(t.accent)},${i + 1}) on conflict (slug) do nothing;`),
);
programs.forEach((p) => {
  const track = tracks.find((t) => t.id === p.trackId)!;
  out.push(
    `insert into public.programs (slug,track_id,name,tagline,format,audience,objectives,promise,price_cents,max_installments,session_minutes,active,sort,icon,draft) values (${q(p.slug)},(select id from public.tracks where slug=${q(track.slug)}),${q(p.name)},${q(p.tagline)},${q(p.format)},${q(p.audience)},${arr(p.objectives)},${q(p.promise)},${p.priceCents},${p.maxInstallments},${p.sessionMinutes},${p.active},${p.order},${q(p.icon)},${!!p.draft}) on conflict (slug) do nothing;`,
  );
  p.sessions.forEach((s) =>
    out.push(
      `insert into public.program_sessions_template (program_id,no,theme,goal,task,material) values ((select id from public.programs where slug=${q(p.slug)}),${s.no},${q(s.theme)},${q(s.goal)},${q(s.task)},${q(s.material)}) on conflict (program_id,no) do nothing;`,
    ),
  );
});
therapists.forEach((t) =>
  out.push(
    `insert into public.therapists (email,name,short,bio,focus,weekdays,start_hour,end_hour) values (${q(t.email)},${q(t.name)},${q(t.short)},${q(t.bio)},${arr(t.focus)},'{${t.weekdays.join(",")}}',${t.startHour},${t.endHour}) on conflict (email) do nothing;`,
  ),
);
holidays.forEach((d) => out.push(`insert into public.holidays (day) values (${q(d)}) on conflict do nothing;`));
const pub = new Set(["startHour", "endHour", "approvalFromHour", "lateSlotNeedsApproval", "minAdvanceHours", "rescheduleDeadlineHours", "pixExpiryMinutes", "passFee", "pixDirectEnabled", "consentVersion"]);
Object.entries(settings).forEach(([k, v]) =>
  out.push(`insert into public.settings (key,value,is_public) values (${q(k)},${q(JSON.stringify(v))}::jsonb,${pub.has(k)}) on conflict (key) do nothing;`),
);
writeFileSync("supabase/migrations/20261203000002_seed.sql", out.join("\n") + "\n");
console.log("ok", out.length, "linhas");
