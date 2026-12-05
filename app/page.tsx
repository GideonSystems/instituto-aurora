import Link from "next/link";
import { ArrowRight, CalendarCheck, CreditCard, Percent, ShieldCheck, Sparkles, Video } from "lucide-react";
import { Mark } from "@/components/Logo";
import { Book, Catalog, Faq, Therapists } from "@/components/home";
import { Float, Reveal, Rise } from "@/components/motion";
import { settings } from "@/lib/seed";

const steps = [
  { t: "Escolha o programa", d: "Leia para quem é, os objetivos e o tema de cada um dos 8 encontros.", icon: Sparkles },
  { t: "Pague no próprio app", d: "Pix com desconto ou cartão em até 12x. Sem enviar comprovante.", icon: CreditCard },
  { t: "Agende quando quiser", d: "Os 8 encontros são liberados na hora. Você vê a agenda real e escolhe os horários.", icon: CalendarCheck },
  { t: "Receba o link do Meet", d: "A confirmação é imediata. O link fica na sua jornada e você recebe um lembrete na véspera.", icon: Video },
];

export default function Home() {
  return (
    <>
      {/* Hero — o amanhecer */}
      <section className="relative isolate overflow-hidden bg-emerald-deep text-paper">
        <div className="dawn-sun" aria-hidden />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-emerald-deep/70 to-transparent" aria-hidden />
        <div className="relative mx-auto grid min-h-[calc(100dvh-68px)] max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:py-20">
          <div>
            <Rise>
              <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-gold/50 bg-gold/10 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gold">
                <Percent size={14} aria-hidden /> {settings.pixDiscountPct}% off no Pix · até 12x no cartão
              </p>
            </Rise>
            <Rise delay={0.1}>
              <h1 className="text-[3.1rem] leading-[0.98] sm:text-[4.4rem] lg:text-[5.6rem]">Desperte uma nova versão de si.</h1>
            </Rise>
            <Rise delay={0.25}>
              <p className="mt-7 max-w-xl text-lg leading-relaxed text-paper/80">
                Programas terapêuticos de 8 encontros, on-line, com psicanalistas. Você escolhe, paga e agenda no app, sem esperar por ninguém.
              </p>
            </Rise>
            <Rise delay={0.4}>
              <div className="mt-9 flex flex-wrap items-center gap-4">
                <Link href="/#programas" className="btn btn-gold cta-pulse px-8 text-base">
                  Começar meu programa <ArrowRight size={20} aria-hidden />
                </Link>
                <Link href="/entrar" className="btn btn-ghost text-paper">Já sou cliente</Link>
              </div>
              <p className="mt-5 flex items-center gap-2 text-sm text-paper/65">
                <ShieldCheck size={16} className="text-gold" aria-hidden /> Pagamento seguro · Liberação imediata · Dados protegidos pela LGPD
              </p>
            </Rise>
          </div>
          <Rise delay={0.35} className="hidden justify-self-center md:block">
            <Float>
              <Mark tone="negative" className="h-[22rem] w-[22rem]" />
            </Float>
          </Rise>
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
      <section className="bg-emerald text-paper">
        <Reveal>
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-5 py-16 md:flex-row md:items-center">
            <div>
              <h2 className="max-w-xl text-[2.4rem] md:text-5xl">O primeiro passo pode ser hoje.</h2>
              <p className="mt-3 text-paper/75">{settings.pixDiscountPct}% off no Pix ou até 12x no cartão. Seus encontros liberados na hora.</p>
            </div>
            <Link href="/#programas" className="btn btn-gold cta-pulse px-8 text-base">
              Escolher meu programa <ArrowRight size={20} aria-hidden />
            </Link>
          </div>
        </Reveal>
      </section>
    </>
  );
}
