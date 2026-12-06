import { Suspense } from "react";
import { CheckoutView } from "@/components/CheckoutView";
import { CheckoutSkeleton } from "@/components/Skeleton";

export const metadata = { title: "Checkout" };

async function Content({ params }: { params: PageProps<"/checkout/[slug]">["params"] }) {
  const { slug } = await params;
  return <CheckoutView slug={slug} />;
}

export default function CheckoutPage(props: PageProps<"/checkout/[slug]">) {
  return (
    <Suspense fallback={<CheckoutSkeleton />}>
      <Content params={props.params} />
    </Suspense>
  );
}
