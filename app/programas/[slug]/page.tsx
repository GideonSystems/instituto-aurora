import { Suspense } from "react";
import { ProgramView } from "@/components/ProgramView";

async function Content({ params }: { params: PageProps<"/programas/[slug]">["params"] }) {
  const { slug } = await params;
  return <ProgramView slug={slug} />;
}

export default function ProgramaPage(props: PageProps<"/programas/[slug]">) {
  return (
    <Suspense fallback={<div className="px-5 py-24 text-center text-ink-soft">Carregando…</div>}>
      <Content params={props.params} />
    </Suspense>
  );
}
