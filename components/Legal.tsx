import type { ReactNode } from "react";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-5 py-14 md:py-20">
      <h1 className="text-[2.6rem] text-emerald md:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-ink-soft">Última atualização: {updated}</p>
      <div className="legal mt-10 space-y-5 text-[0.95rem] leading-relaxed text-ink">{children}</div>
    </article>
  );
}

export const H = ({ children }: { children: ReactNode }) => <h2 className="!mt-10 text-3xl text-emerald">{children}</h2>;
