import { Suspense } from "react";
import { ProgramView } from "@/components/ProgramView";
import { ProgramSkeleton } from "@/components/Skeleton";

async function Content({ params }: { params: PageProps<"/programas/[slug]">["params"] }) {
  const { slug } = await params;
  return <ProgramView slug={slug} />;
}

export default function ProgramaPage(props: PageProps<"/programas/[slug]">) {
  return (
    <Suspense fallback={<ProgramSkeleton />}>
      <Content params={props.params} />
    </Suspense>
  );
}
