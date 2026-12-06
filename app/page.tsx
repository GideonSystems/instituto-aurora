import Link from "next/link";
import { ArrowRight, CalendarCheck, CreditCard, Percent, ShieldCheck, Sparkles, Video } from "lucide-react";
import { Book, Catalog, Faq, Therapists } from "@/components/home";
import { Reveal, Rise } from "@/components/motion";
import { settings } from "@/lib/seed";

const steps = [
  { t: "Escolha o programa", d: "Leia para quem é, os objetivos e o tema de cada um dos 8 encontros.", icon: Sparkles },
  { t: "Pague no próprio app", d: "Pix com desconto ou cartão em até 12x. Sem enviar comprovante.", icon: CreditCard },
  { t: "Agende quando quiser", d: "Os 8 encontros são liberados na hora. Você vê a agenda real e escolhe os horários.", icon: CalendarCheck },
  { t: "Receba o link do Meet", d: "A confirmação é imediata. O link fica na sua jornada e você recebe um lembrete na véspera.", icon: Video },
];

/** Colinas em camadas, usando os seis verdes da paleta: do mais claro (ao fundo) ao mais vivo (à frente). */
function Hills() {
  const layers = [
    { fill: "#e1f0d8", d: "M0 150 C180 90 340 120 520 150 S860 190 1040 140 S1300 80 1440 130 V360 H0Z" },
    { fill: "#d3e9c8", d: "M0 190 C200 140 380 200 600 190 S960 130 1160 180 S1360 210 1440 170 V360 H0Z" },
    { fill: "#c3e1b6", d: "M0 235 C220 200 420 250 640 232 S1000 190 1200 232 S1380 250 1440 226 V360 H0Z" },
    { fill: "#b1d99f", d: "M0 275 C240 245 460 290 700 272 S1080 240 1260 276 S1400 290 1440 270 V360 H0Z" },
    { fill: "#9ccf85", d: "M0 315 C260 292 520 328 760 312 S1120 292 1300 318 S1410 326 1440 314 V360 H0Z" },
  ];
  return (
    <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-[44%] min-h-[210px] w-full" viewBox="0 0 1440 360" preserveAspectRatio="none" aria-hidden focusable="false">
      {layers.map((l) => <path key={l.fill} d={l.d} fill={l.fill} />)}
    </svg>
  );
}

export default function Home() {
  return (
    <>
      {/* Hero — o amanhecer, em folhas: o sol sobe atrás de colinas na paleta suave */}
      <section className="hero-sky relative isolate overflow-hidden text-ink">
        <div className="dawn-sun" aria-hidden />
        <Hills />
        <div className="relative mx-auto flex min-h-[calc(100dvh-68px)] max-w-6xl flex-col justify-center px-5 pb-56 pt-16 sm:pb-64 md:pb-72 md:pt-20">
          <div className="max-w-3xl">
            <Rise>
              <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-gold-deep/25 bg-white/60 px-4 py-2 text-sm font-semibold text-gold-deep">
                <Percent size={14} aria-hidden /> {settings.pixDiscountPct}% off no Pix e até 12x no cartão
              </p>
            </Rise>
            <Rise delay={0.1}>
              <h1 className="text-[3.1rem] leading-[0.98] text-emerald sm:text-[4.4rem] lg:text-[5.6rem]">Desperte uma nova versão de si.</h1>
            </Rise>
            <Rise delay={0.25}>
              <p className="mt-7 max-w-xl text-lg leading-relaxed text-ink-soft">
                Programas terapêuticos de 8 encontros, on-line, com psicanalistas. Você escolhe, paga e agenda no app, sem esperar por ninguém.
              </p>
            </Rise>
            <Rise delay={0.4}>
              <div className="mt-9 flex flex-wrap items-center gap-4">
                <Link href="/#programas" className="btn btn-primary px-8 text-base shadow-[0_10px_28px_-12px_rgba(33,83,61,0.55)]">
                  Começar meu programa <ArrowRight size={20} aria-hidden />
                </Link>
                <Link href="/entrar" className="btn btn-ghost bg-white/50 text-emerald">Já sou cliente</Link>
              </div>
              <p className="mt-5 flex items-center gap-2 text-sm text-ink-soft">
                <ShieldCheck size={16} className="text-emerald-mid" aria-hidden /> Pagamento seguro, liberação imediata e dados protegidos pela LGPD
              </p>
            </Rise>
          </div>
        </div>
      </section>

      {/* Faixa de condições */}
      <section className="border-b border-line bg-gold-pale">
        <div className="mx-auto grid max-w-6xl gap-4 px-5 py-6 text-emerald sm:grid-cols-3">
          <p className="flex items-center gap-3 font-semibold"><Percent size={22} className="text-gold-deep" aria-hidden /> {settings.pixDiscountPct}% de desconto no Pix</p>
          <p className="flex items-center gap-3 font-semibold"><CreditCard size={22} className="text-gold-deep" aria-hidden /> Parcele em até 12x no cartão</p>
          <p className="flex items-center gap-3 font-semibold"><CalendarCheck size={22} className="text-gold-deep" aria-hidden /> Agenda liberada na hora</p>
        </div>
      </section>

      {/* Programas */}
      <section id="programas" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20 md:py-28">
        <Reveal>
          <h2 className="max-w-3xl text-[2.6rem] text-emerald md:text-6xl">Três trilhas, seis programas.</h2>
          <p className="mt-5 max-w-xl text-ink-soft">
            Cada programa tem oito encontros com um tema por semana, tarefas leves entre as sessões e um psicanalista que acompanha o seu caminho.
          </p>
        </Reveal>
        <div className="mt-12">
          <Catalog />
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="scroll-mt-20 bg-paper-deep/70">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:py-28">
          <Reveal>
            <h2 className="text-[2.6rem] text-emerald md:text-6xl">Do primeiro clique ao primeiro encontro.</h2>
            <p className="mt-5 max-w-sm text-ink-soft">Tudo acontece no aplicativo. A equipe só entra quando você precisa de um ajuste fora do comum.</p>
          </Reveal>
          <ol className="divide-y divide-line border-y border-line">
            {steps.map((s, i) => (
              <li key={s.t}>
                <Reveal delay={i * 0.08} className="grid grid-cols-[3.5rem_1fr] items-baseline gap-4 py-6">
                  <span className="font-display text-5xl leading-none text-gold-deep">{i + 1}</span>
                  <div>
                    <h3 className="flex items-center gap-3 text-[1.7rem] text-emerald"><s.icon size={22} className="text-gold-deep" aria-hidden />{s.t}</h3>
                    <p className="mt-1.5 text-[0.95rem] text-ink-soft">{s.d}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Psicanalistas */}
      <section id="psicanalistas" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20 md:py-28">
        <Reveal>
          <h2 className="text-[2.6rem] text-emerald md:text-6xl">Quem acompanha você.</h2>
          <p className="mt-5 max-w-xl text-ink-soft">No checkout, você escolhe com quem quer fazer o seu programa.</p>
        </Reveal>
        <div className="mt-12">
          <Reveal><Therapists /></Reveal>
        </div>
        <div className="mt-10">
          <Reveal><Book /></Reveal>
        </div>
      </section>

      {/* Dúvidas */}
      <section id="duvidas" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20 md:pb-28">
        <Reveal>
          <h2 className="text-[2.6rem] text-emerald md:text-5xl">Dúvidas frequentes</h2>
          <div className="mt-10"><Faq /></div>
        </Reveal>
      </section>

      {/* Convite final */}
      <section className="bg-emerald-soft text-emerald">
        <Reveal>
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-5 py-16 md:flex-row md:items-center">
            <div>
              <h2 className="max-w-xl text-[2.4rem] md:text-5xl">O primeiro passo pode ser hoje.</h2>
              <p className="mt-3 text-ink-soft">{settings.pixDiscountPct}% off no Pix ou até 12x no cartão. Seus encontros liberados na hora.</p>
            </div>
            <Link href="/#programas" className="btn btn-primary px-8 text-base">
              Escolher meu programa <ArrowRight size={20} aria-hidden />
            </Link>
          </div>
        </Reveal>
      </section>
    </>
  );
}
