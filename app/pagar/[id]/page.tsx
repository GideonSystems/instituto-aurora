import { Suspense } from "react";
import { PagarView } from "@/components/PagarView";

export const metadata = { title: "Pagamento", robots: { index: false, follow: false } };

async function Content({ params }: { params: PageProps<"/pagar/[id]">["params"] }) {
  const { id } = await params;
  return <PagarView id={id} />;
}

export default function PagarPage(props: PageProps<"/pagar/[id]">) {
  return (
    <Suspense fallback={null}>
      <Content params={props.params} />
    </Suspense>
  );
}
