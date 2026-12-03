import Link from "next/link";
import { Mark } from "@/components/Logo";
import { Catalog, Faq, Therapists } from "@/components/home";

const steps = [
  { t: "Escolha o programa", d: "Leia para quem é, os objetivos e o tema de cada um dos 8 encontros." },
  { t: "Pague no próprio app", d: "Pix automático, cartão em até 12x ou Pix direto. Sem enviar comprovante." },
  { t: "Agende quando quiser", d: "Os 8 encontros são liberados na hora. Você vê a agenda real e escolhe os horários." },
  { t: "Receba o link do Meet", d: "A confirmação é imediata, com o link por e-mail e um lembrete 1 hora antes." },
];

export default function Home() {
  return (
    <>
      {/* Hero — o amanhecer */}
      <section className="relative isolate overflow-hidden bg-emerald-deep text-paper">
        <div className="dawn-sun" aria-hidden />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-emerald-deep/70 to-transparent" aria-hidden />
        <div className="relative mx-auto grid min-h-[calc(100dvh-68px)] max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:py-20">
          <div className="hero-rise">
            <h1 className="text-[3.1rem] leading-[0.98] sm:text-[4.4rem] lg:text-[5.6rem]">
              Desperte uma nova versão de si.
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-relaxed text-paper/80">
              Programas terapêuticos de 8 encontros, on-line, com psicanalistas. Você escolhe, paga e agenda no app,
              sem esperar por ninguém.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/#programas" className="btn btn-gold">
                Conhecer os programas
              </Link>
              <Link href="/entrar" className="btn btn-ghost text-paper">
                Já sou cliente
              </Link>
            </div>
          </div>
          <div className="hero-rise hidden justify-self-center md:block" style={{ animationDelay: "0.35s" }} aria-hidden>
            <Mark tone="negative" className="h-[22rem] w-[22rem]" />
          </div>
        </div>
      </section>

      {/* Programas */}
      <section id="programas" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20 md:py-28">
        <h2 className="max-w-3xl text-[2.6rem] text-emerald md:text-6xl">Três trilhas, seis programas.</h2>
        <p className="mt-5 max-w-xl text-ink-soft">
          Cada programa tem oito encontros com um tema por semana, tarefas leves entre as sessões e um psicanalista que acompanha o seu caminho.
        </p>
        <div className="mt-12">
          <Catalog />
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="scroll-mt-20 bg-paper-deep/70">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:py-28">
          <div>
            <h2 className="text-[2.6rem] text-emerald md:text-6xl">Do primeiro clique ao primeiro encontro.</h2>
            <p className="mt-5 max-w-sm text-ink-soft">Tudo acontece no aplicativo. A equipe só entra quando você precisa de um ajuste fora do comum.</p>
          </div>
          <ol className="divide-y divide-line border-y border-line">
            {steps.map((s, i) => (
              <li key={s.t} className="grid grid-cols-[3.5rem_1fr] items-baseline gap-4 py-6">
                <span className="font-display text-5xl leading-none text-gold-deep">{i + 1}</span>
                <div>
                  <h3 className="text-[1.7rem] text-emerald">{s.t}</h3>
                  <p className="mt-1.5 text-[0.95rem] text-ink-soft">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Psicanalistas */}
      <section id="psicanalistas" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20 md:py-28">
        <h2 className="text-[2.6rem] text-emerald md:text-6xl">Quem acompanha você.</h2>
        <p className="mt-5 max-w-xl text-ink-soft">No checkout, você escolhe com quem quer fazer o seu programa.</p>
        <div className="mt-12">
          <Therapists />
        </div>
      </section>

      {/* Dúvidas */}
      <section id="duvidas" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20 md:pb-28">
        <h2 className="text-[2.6rem] text-emerald md:text-5xl">Dúvidas frequentes</h2>
        <div className="mt-10">
          <Faq />
        </div>
      </section>

      {/* Convite final */}
      <section className="bg-emerald text-paper">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-5 py-16 md:flex-row md:items-center">
          <h2 className="max-w-xl text-[2.4rem] md:text-5xl">O primeiro passo pode ser hoje.</h2>
          <Link href="/#programas" className="btn btn-gold">
            Escolher meu programa
          </Link>
        </div>
      </section>
    </>
  );
}
