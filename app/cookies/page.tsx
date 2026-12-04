import { H, LegalPage } from "@/components/Legal";
import { CookieSettingsButton } from "@/components/CookieConsent";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Política de Cookies" };

export default function Cookies() {
  return (
    <LegalPage title="Política de Cookies" updated={LEGAL.updated}>
      <p>Cookies e armazenamento local são pequenos arquivos guardados no seu navegador. Veja como usamos e como controlar.</p>

      <H>Categorias</H>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line text-emerald"><th className="py-2 pr-4">Categoria</th><th className="py-2 pr-4">Para que serve</th><th className="py-2">Base</th></tr>
          </thead>
          <tbody className="align-top">
            <tr className="border-b border-line"><td className="py-3 pr-4 font-semibold">Estritamente necessários</td><td className="py-3 pr-4">Manter você logado (sessão do Supabase), guardar sua jornada e suas escolhas de cookies. Sem eles o serviço não funciona.</td><td className="py-3">Execução do serviço (não dependem de consentimento)</td></tr>
            <tr className="border-b border-line"><td className="py-3 pr-4 font-semibold">Desempenho e estatísticas</td><td className="py-3 pr-4">Medir de forma agregada a velocidade e o uso do site para melhorá-lo. Hoje o site <strong>não usa</strong> ferramentas desse tipo; se passar a usar, só ativa com o seu consentimento.</td><td className="py-3">Consentimento</td></tr>
            <tr><td className="py-3 pr-4 font-semibold">Marketing</td><td className="py-3 pr-4">Anúncios e remarketing. Hoje <strong>não usamos</strong>.</td><td className="py-3">Consentimento</td></tr>
          </tbody>
        </table>
      </div>

      <H>Como gerenciar</H>
      <p>Você pode mudar sua escolha a qualquer momento e com a mesma facilidade com que aceitou:</p>
      <CookieSettingsButton />
      <p>Também é possível apagar cookies e dados do site nas configurações do navegador. Isso pode deslogar você.</p>

      <p>Registramos sua escolha (data e versão) no seu próprio navegador por até 12 meses. Dúvidas: {LEGAL.dpoEmail}.</p>
    </LegalPage>
  );
}
