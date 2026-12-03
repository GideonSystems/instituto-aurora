import { Suspense } from "react";
import { CheckoutView } from "@/components/CheckoutView";

export const metadata = { title: "Checkout" };

async function Content({ params }: { params: PageProps<"/checkout/[slug]">["params"] }) {
  const { slug } = await params;
  return <CheckoutView slug={slug} />;
}

export default function CheckoutPage(props: PageProps<"/checkout/[slug]">) {
  return (
    <Suspense fallback={<div className="px-5 py-24 text-center text-ink-soft">Carregando…</div>}>
      <Content params={props.params} />
    </Suspense>
  );
}
