"use client";

import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useDB } from "@/lib/store";
import { Price } from "./Price";
import { Reveal } from "./motion";
import { Skeleton } from "./Skeleton";
import { useReady } from "@/lib/store";
import { ProgramIcon } from "./ProgramIcon";

export function Catalog() {
  const db = useDB();
  const ready = useReady();
  if (!ready) return <CatalogSkeleton />;
  return (
    <div className="space-y-4">
      {db.tracks.map((t, i) => {
        const progs = db.programs.filter((p) => p.trackId === t.id && p.active).sort((a, b) => a.order - b.order);
        if (!progs.length) return null;
        return (
          <Reveal key={t.id}>
          <article
            className="grid gap-8 rounded-[28px] border border-line bg-paper-deep/60 p-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12 md:p-10"
            style={{ ["--accent" as string]: t.accent }}
          >
            <div>
              <span className="block h-1 w-14 rounded-full" style={{ background: t.accent }} aria-hidden />
              <h3 className="mt-5 text-[2.1rem] leading-[1.05] md:text-[2.6rem]" style={{ color: t.accent }}>
                {t.name}
              </h3>
              <p className="mt-4 max-w-sm text-[0.95rem] text-ink-soft">{t.summary}</p>
              <p className="mt-5 text-sm font-semibold text-ink">
                {t.format === "casal" ? "Para casais" : "Individual"}
                <span className="font-normal text-ink-soft"> · 8 encontros por programa</span>
              </p>
            </div>
            <ul className="divide-y divide-line self-center border-y border-line">
              {progs.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/programas/${p.slug}`}
                    className="group flex items-center gap-4 py-5 transition-colors hover:bg-paper/70 md:gap-5 md:px-3"
                  >
                    <span
                      className="grid h-14 w-14 shrink-0 place-items-center rounded-full text-paper"
                      style={{ background: t.accent }}
                    >
                      <ProgramIcon name={p.icon} size={26} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[1.65rem] leading-none text-emerald">{p.name}</span>
                      <span className="mt-1.5 block text-sm text-ink-soft">{p.tagline}</span>
                      <span className="mt-3 block">
                        <Price priceCents={p.priceCents} maxInstallments={p.maxInstallments} settings={db.settings} />
                      </span>
                    </span>
                    <ArrowRight
                      size={20}
                      className="shrink-0 text-emerald transition-transform group-hover:translate-x-1"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
            <span className="sr-only">Trilha {i + 1} de {db.tracks.length}</span>
          </article>
          </Reveal>
        );
      })}
    </div>
  );
}

export function Therapists() {
  const db = useDB();
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {db.therapists.map((t) => (
        <div key={t.id} className="flex gap-5 rounded-[28px] bg-emerald p-6 text-paper md:p-8">
          <div
            className="grid h-20 w-20 shrink-0 place-items-center rounded-full border border-gold/60 bg-emerald-mid font-display text-4xl text-gold"
            aria-hidden
          >
            {t.short[0]}
          </div>
          <div>
            <h3 className="text-[1.7rem]">{t.name}</h3>
            <p className="mt-2 text-sm leading-relaxed text-paper/75">{t.bio}</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {t.focus.map((f) => (
                <li key={f} className="rounded-full border border-paper/25 px-3 py-1 text-xs text-paper/85">
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}
    </div>
  );
}

const faqs = [
  {
    q: "Preciso esperar alguém aprovar meu pagamento ou meu agendamento?",
    a: "Não. Pagando por Pix automático ou cartão, seus 8 encontros são liberados na hora e você escolhe os horários sozinha(o). Só horários a partir das 19h, Pix direto na chave e remarcações fora do prazo passam por uma confirmação rápida da equipe.",
  },
  {
    q: "Como recebo o link da sessão?",
    a: "Ao confirmar cada encontro, o link do Google Meet fica na sua jornada, com um botão para entrar, e também avisamos você. Enviamos um lembrete na véspera do encontro.",
  },
  {
    q: "Posso remarcar ou cancelar?",
    a: "Sim. Até 24 horas antes, você remarca ou cancela e o crédito volta para a sua jornada. Depois desse prazo, a remarcação é analisada pela equipe.",
  },
  {
    q: "Como funcionam os programas de casal?",
    a: "Quem compra convida o(a) parceiro(a) por e-mail. Os dois acessam a jornada e recebem o link do Meet. Os check-ins entre os encontros são individuais e privados.",
  },
  {
    q: "O programa de intimidade tem conteúdo explícito?",
    a: "Não. A linguagem é respeitosa e sóbria, em coerência com os princípios cristãos que orientam o programa, com foco em diálogo, cuidado e cumplicidade.",
  },
  {
    q: "Isso substitui atendimento de emergência?",
    a: "Não. Em crise ou risco imediato, ligue para o CVV no 188 (24 horas, gratuito) ou procure o pronto-atendimento mais próximo.",
  },
];

export function Faq() {
  return (
    <div className="divide-y divide-line border-y border-line">
      {faqs.map((f) => (
        <details key={f.q} className="group py-1">
          <summary className="flex min-h-14 items-center justify-between gap-6 py-3 text-left font-display text-[1.4rem] leading-snug text-emerald">
            {f.q}
            <ChevronDown className="chev shrink-0 text-gold-deep transition-transform" size={22} aria-hidden />
          </summary>
          <p className="max-w-2xl pb-5 text-[0.95rem] text-ink-soft">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

function CatalogSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Carregando programas">
      {[0, 1].map((i) => (
        <div key={i} className="grid gap-8 rounded-[28px] border border-line bg-paper-deep/60 p-6 md:grid-cols-[5fr_7fr] md:p-10">
          <div className="space-y-4">
            <Skeleton className="h-1 w-14" />
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-16 w-full" />
          </div>
          <div className="space-y-5">
            {[0, 1].map((j) => (
              <div key={j} className="flex items-center gap-4">
                <Skeleton className="h-14 w-14 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-6 w-1/2" />
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-10 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
