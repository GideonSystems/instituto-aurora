import { Suspense } from "react";
import { notFound } from "next/navigation";
import { TherapistPanel } from "@/components/Therapist";
import { PanelSkeleton } from "@/components/Skeleton";

export const metadata = { title: "Minha agenda", robots: { index: false, follow: false } };

// /terapeuta é gerada no build; /terapeuta/paciente/<id> usa a mesma tela, montada no navegador.
export function generateStaticParams() {
  return [{ rota: [] }];
}

export default async function TerapeutaPage({ params }: PageProps<"/terapeuta/[[...rota]]">) {
  const { rota = [] } = await params;
  if (rota.length && !(rota.length === 2 && rota[0] === "paciente")) notFound();
  return (
    <Suspense fallback={<PanelSkeleton label="Carregando a agenda" />}>
      <TherapistPanel />
    </Suspense>
  );
}
