import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Admin } from "@/components/Admin";
import { ADMIN_SECTIONS } from "@/lib/paths";
import { PanelSkeleton } from "@/components/Skeleton";

export const metadata = { title: "Gestão", robots: { index: false, follow: false } };

// Cada seção tem o próprio endereço (/admin, /admin/matriculas…), todas geradas no build.
export function generateStaticParams() {
  return [{ secao: [] }, ...ADMIN_SECTIONS.map((s) => ({ secao: [s] }))];
}

export default async function AdminPage({ params }: PageProps<"/admin/[[...secao]]">) {
  const { secao = [] } = await params;
  if (secao.length > 1 || (secao[0] && !ADMIN_SECTIONS.includes(secao[0]))) notFound();
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Admin />
    </Suspense>
  );
}
