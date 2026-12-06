"use client";

import Link from "next/link";
import Image from "next/image";
import bookCover from "@/public/livro/manual-antiabuso-capa.jpg";
import { useState } from "react";
import { ArrowRight, Award, BookOpen, ChevronDown } from "lucide-react";
import type { Therapist } from "@/lib/types";
import { useDB } from "@/lib/store";
import { Price } from "./Price";
import { Reveal } from "./motion";
import { Skeleton } from "./Skeleton";
import { useLoaded } from "@/lib/store";
import { ProgramIcon } from "./ProgramIcon";

export function Catalog() {
  const db = useDB();
  const ready = useLoaded();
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
      {db.therapists.map((t) => <TherapistCard key={t.id} t={t} />)}
    </div>
  );
}

function TherapistCard({ t }: { t: Therapist }) {
  const [open, setOpen] = useState(false);
  const paras = t.bio.split(/\n\s*\n/).filter(Boolean);
  return (
    <article className="flex flex-col gap-5 rounded-[28px] border border-line bg-emerald-soft p-6 text-ink sm:flex-row md:p-8">
      <div
        className="grid h-20 w-20 shrink-0 place-items-center rounded-full border border-gold-deep/40 bg-white font-display text-4xl text-emerald"
        aria-hidden
      >
        {t.short[0]}
      </div>
      <div className="min-w-0">
        <h3 className="text-[1.7rem] leading-tight text-emerald">{t.name}</h3>
        {t.title && <p className="mt-1 text-xs tracking-wide text-gold-deep">{t.title}</p>}
        <div id={`bio-${t.id}`} className="mt-3 space-y-3 text-sm leading-relaxed text-ink-soft">
          {(open ? paras : paras.slice(0, 1)).map((p, i) => <p key={i}>{p}</p>)}
        </div>
        {paras.length > 1 && (
          <button className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-emerald underline underline-offset-4" aria-expanded={open} aria-controls={`bio-${t.id}`} onClick={() => setOpen(!open)}>
            {open ? "Mostrar menos" : "Ler bio completa"}
          </button>
        )}
        <ul className="mt-4 flex flex-wrap gap-2">
          {t.focus.map((f) => (
            <li key={f} className="rounded-full border border-emerald/25 bg-white/60 px-3 py-1 text-xs text-ink-soft">{f}</li>
          ))}
        </ul>
        {!!t.credentials?.length && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.18em] text-gold-deep"><Award size={14} aria-hidden /> CERTIFICADOS</p>
            <ul className="mt-1 text-sm">
              {t.credentials.map((c) => (
                <li key={c.title} className="py-1.5">
                  {c.file ? (
                    <a href={c.file} target="_blank" rel="noopener noreferrer" className="inline-block py-1 underline decoration-emerald/30 underline-offset-4 hover:decoration-emerald">{c.title}</a>
                  ) : c.title}
                  <span className="block text-xs text-ink-soft">{c.org} · {c.year}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}

/** Livro da equipe. */
export function Book() {
  return (
    <div className="grid items-center gap-8 rounded-[28px] border border-gold/50 bg-gold-pale/40 p-6 md:grid-cols-[220px_1fr] md:p-10">
      <div className="relative mx-auto aspect-[2/3] w-44 overflow-hidden rounded-r-xl rounded-l-sm bg-[#e9e9e7] shadow-[8px_10px_30px_rgba(0,0,0,.35)] md:w-full">
        <div className="absolute inset-x-0 bottom-0 h-[78%]">
          <Image src={bookCover} alt="" fill sizes="(min-width: 768px) 220px, 176px" placeholder="blur" className="object-cover object-top" />
        </div>
        <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-[#e9e9e7] from-70% to-transparent px-4 pb-8 pt-5 text-center">
          <p className="font-display text-[1.35rem] font-semibold leading-[1.05] tracking-wide text-[#1a1a1a]">MANUAL ANTIABUSO RELIGIOSO</p>
        </div>
        <p className="absolute inset-x-0 bottom-3 text-center text-[0.6rem] tracking-[0.25em] text-paper/80">DAVID SANTOS · PAULA CARDOSO</p>
      </div>
      <div>
        <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-gold-deep"><BookOpen size={15} aria-hidden /> LIVRO DA EQUIPE</p>
        <h3 className="mt-2 text-[2.2rem] leading-tight text-emerald md:text-5xl">Manual Antiabuso Religioso</h3>
        <p className="mt-1 text-ink-soft">Como identificar, superar e reconstruir sua fé</p>
        <p className="mt-4 max-w-2xl leading-relaxed">
          Escrito por David Santos e Paula Cardoso a partir da própria travessia, o manual ajuda a reconhecer quando o zelo
          religioso vira controle: a linguagem da culpa, o narcisismo no púlpito, o trauma religioso, o dinheiro como
          ferramenta de poder. Termina com um guia de saída e reconstrução em 14 dias.
        </p>
        <p className="mt-3 text-sm text-ink-soft">1ª edição · Rio de Janeiro, 2026</p>
      </div>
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
