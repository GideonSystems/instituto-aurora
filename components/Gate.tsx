import Link from "next/link";

export function Gate({ title, text, cta, href }: { title: string; text: string; cta: string; href: string }) {
  return (
    <section className="mx-auto max-w-lg px-5 py-24 text-center">
      <h1 className="text-5xl text-emerald">{title}</h1>
      <p className="mt-4 text-ink-soft">{text}</p>
      <Link href={href} className="btn btn-primary mt-8">
        {cta}
      </Link>
    </section>
  );
}
