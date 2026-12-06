import { Suspense } from "react";
import { MatriculaView } from "@/components/MatriculaView";

export const metadata = { title: "Matrícula", robots: { index: false, follow: false } };

async function Content({ params }: { params: PageProps<"/matricula/[id]">["params"] }) {
  const { id } = await params;
  return <MatriculaView id={id} />;
}

export default function MatriculaPage(props: PageProps<"/matricula/[id]">) {
  return (
    <Suspense fallback={null}>
      <Content params={props.params} />
    </Suspense>
  );
}
