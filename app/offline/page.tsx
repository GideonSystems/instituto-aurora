import { Mark } from "@/components/Logo";

export const metadata = { title: "Sem conexão" };

export default function Offline() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center px-5 py-24 text-center">
      <Mark className="h-16 w-16" tone="duo" />
      <h1 className="mt-8 text-4xl">Você está sem conexão</h1>
      <p className="mt-4 text-ink-soft">
        Assim que a internet voltar, sua jornada e seus encontros aparecem aqui de novo. Seu link do Meet também chega por e-mail.
      </p>
    </section>
  );
}
