import { CheckoutView } from "@/components/CheckoutView";

export const metadata = { title: "Checkout" };

export default async function CheckoutPage({ params }: PageProps<"/checkout/[slug]">) {
  const { slug } = await params;
  return <CheckoutView slug={slug} />;
}
