import { ProgramView } from "@/components/ProgramView";

export default async function ProgramaPage({ params }: PageProps<"/programas/[slug]">) {
  const { slug } = await params;
  return <ProgramView slug={slug} />;
}
