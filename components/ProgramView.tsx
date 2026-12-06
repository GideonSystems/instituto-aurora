"use client";

import Link from "next/link";
import { ArrowLeft, Check, Clock, Video } from "lucide-react";
import { useDB, useReady } from "@/lib/store";
import { Price } from "./Price";
import { ProgramIcon } from "./ProgramIcon";
import { ProgramSkeleton } from "./Skeleton";

export function ProgramView({ slug }: { slug: string }) {
  const db = useDB();
  const ready = useReady();
  const p = db.programs.find((x) => x.slug === slug);
  const track = p && db.tracks.find((t) => t.id === p.trackId);
  const therapists = p ? db.therapists.filter((t) => t.programIds === "all" || t.programIds.includes(p.id)) : [];

  if (!p || !track) {
    if (!ready) return <ProgramSkeleton />;
    return (
      <section className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="text-4xl text-emerald">Programa não encontrado</h1>
        <Link href="/#programas" className="btn btn-primary mt-8">
          Ver todos os programas
        </Link>
      </section>
    );
  }

  return (
    <>
      <section className="border-b border-line/70 text-ink" style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${track.accent} 16%, #eef6e8) 0%, #f6faf1 100%)` }}>
        <div className="mx-auto max-w-6xl px-5 pb-14 pt-8 md:pb-20">
          <Link href="/#programas" className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-soft hover:text-emerald">
            <ArrowLeft size={16} aria-hidden /> {track.name}
          </Link>
          <div className="mt-6 flex items-start gap-5">
            <span className="hidden h-20 w-20 shrink-0 place-items-center rounded-full bg-white/70 ring-1 ring-line sm:grid" style={{ color: track.accent }}>
              <ProgramIcon name={p.icon} size={38} />
            </span>
            <div>
              <h1 className="text-[2.8rem] leading-[1.05] text-emerald md:text-[5rem]">{p.name}</h1>
              <p className="mt-4 max-w-2xl font-display text-[1.5rem] leading-snug text-ink-soft md:text-[1.7rem]">{p.tagline}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:py-20">
        <div className="space-y-16">
          <div>
            <h2 className="text-4xl text-emerald">Para quem é</h2>
            <p className="mt-4 max-w-xl text-[1.05rem] text-ink-soft">{p.audience}</p>
          </div>

          <div>
            <h2 className="text-4xl text-emerald">O que você vai trabalhar</h2>
            <ul className="mt-5 space-y-3">
              {p.objectives.map((o) => (
                <li key={o} className="flex gap-3 text-[1.02rem]">
                  <Check size={20} className="mt-1 shrink-0 text-gold-deep" aria-hidden />
                  <span>{o}</span>
                </li>
              ))}
            </ul>
            <p className="mt-6 max-w-xl border-l-2 border-gold pl-5 font-display text-[1.5rem] leading-snug text-emerald">{p.promise}</p>
          </div>

          <div>
            <h2 className="text-4xl text-emerald">Os {p.sessions.length} encontros</h2>
            <ol className="mt-6 divide-y divide-line border-y border-line">
              {p.sessions.map((s) => (
                <li key={s.no} className="grid grid-cols-[2.6rem_1fr] gap-3 py-5">
                  <span className="font-display text-4xl leading-none" style={{ color: track.accent }}>
                    {s.no}
                  </span>
                  <div>
                    <h3 className="text-[1.5rem] leading-tight text-emerald">{s.theme}</h3>
                    <p className="mt-1 text-[0.95rem] text-ink-soft">{s.goal}</p>
                    <p className="mt-2 text-sm text-ink">
                      <span className="font-semibold">Entre encontros:</span> {s.task}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <h2 className="text-4xl text-emerald">Psicanalistas disponíveis</h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2">
              {therapists.map((t) => (
                <li key={t.id} className="rounded-2xl border border-line bg-paper-deep/60 p-5">
                  <p className="font-display text-2xl text-emerald">{t.name}</p>
                  <p className="mt-1 text-sm text-ink-soft">{t.focus.join(" · ")}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <aside className="md:sticky md:top-24 md:self-start">
          <div className="rounded-[28px] bg-emerald p-7 text-paper">
            <p className="text-sm text-paper/70">Investimento</p>
            <div className="mt-2"><Price priceCents={p.priceCents} maxInstallments={p.maxInstallments} settings={db.settings} tone="dark" /></div>
            <ul className="mt-6 space-y-3 text-sm">
              <li className="flex items-center gap-3">
                <Video size={18} className="text-gold" aria-hidden />
                {p.sessions.length} encontros on-line, {p.sessionMinutes} min cada
              </li>
              <li className="flex items-center gap-3">
                <Clock size={18} className="text-gold" aria-hidden />
                {p.format === "casal" ? "Programa para casais" : "Programa individual"}
              </li>
              <li className="flex items-center gap-3">
                <Check size={18} className="text-gold" aria-hidden />
                Liberação imediata após o pagamento
              </li>
            </ul>
            <Link href={`/checkout/${p.slug}`} className="btn btn-gold mt-7 w-full">
              Quero começar
            </Link>
          </div>
          {p.format === "casal" && (
            <p className="mt-4 px-2 text-sm text-ink-soft">Quem compra convida o(a) parceiro(a) depois do pagamento. Os check-ins são individuais e privados.</p>
          )}
        </aside>
      </div>
    </>
  );
}
