import Link from "next/link";
import { H, LegalPage } from "@/components/Legal";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Política de Privacidade" };

export default function Privacidade() {
  return (
    <LegalPage title="Política de Privacidade" updated={LEGAL.updated}>
      <p>
        Esta política explica como o Instituto Aurora trata seus dados pessoais, em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018, “LGPD”).
      </p>

      <H>1. Quem é o controlador</H>
      <p>
        {LEGAL.company}, CNPJ {LEGAL.cnpj}, {LEGAL.address}. Encarregado pelo tratamento de dados (art. 41): {LEGAL.dpoName}, {LEGAL.dpoEmail}.
      </p>

      <H>2. Dados que coletamos</H>
      <ul className="list-disc space-y-2 pl-6">
        <li><strong>Identificação e contato:</strong> nome, e-mail, WhatsApp, CPF (necessário para emitir a cobrança).</li>
        <li><strong>Dados de pagamento:</strong> forma, valor e situação da cobrança. Dados de cartão são digitados no formulário seguro do Mercado Pago e não passam pelos nossos servidores.</li>
        <li><strong>Dados de saúde e do acompanhamento (sensíveis):</strong> programa contratado, agenda dos encontros, check-ins e anotações feitas por você na jornada.</li>
        <li><strong>Dados técnicos:</strong> endereço IP, dispositivo e registros de acesso, para segurança e prevenção de fraude.</li>
      </ul>

      <H>3. Para que usamos e em qual base legal</H>
      <ul className="list-disc space-y-2 pl-6">
        <li>Prestar o atendimento, liberar sessões e agendar encontros: execução de contrato (art. 7º, V) e, para dados de saúde, <strong>consentimento específico e destacado</strong> (art. 11, I).</li>
        <li>Cobrar, emitir comprovantes e cumprir obrigações fiscais: execução de contrato e obrigação legal (art. 7º, II e V).</li>
        <li>Enviar mensagens de serviço (confirmação, lembretes, links): execução de contrato.</li>
        <li>Segurança, prevenção a fraudes e defesa em processos: legítimo interesse (art. 7º, IX) e exercício regular de direitos (art. 7º, VI).</li>
        <li>Cookies e tecnologias não essenciais: somente com o seu consentimento (veja a <Link href="/cookies" className="underline">Política de Cookies</Link>).</li>
      </ul>

      <H>4. Com quem compartilhamos</H>
      <p>Compartilhamos o mínimo necessário, apenas com operadores contratados para o serviço:</p>
      <ul className="list-disc space-y-2 pl-6">
        <li><strong>Mercado Pago</strong> (processamento de pagamentos);</li>
        <li><strong>Hostinger</strong> (servidor, banco de dados e hospedagem do site);</li>
        <li><strong>Google</strong> (agenda e videochamada Google Meet, quando o encontro é confirmado; e a IA Gemini, que ajuda a psicanalista a redigir o registro do encontro a partir da transcrição);</li>
        <li>o(a) psicanalista que você escolheu, que acessa apenas os dados dos seus próprios atendimentos.</li>
      </ul>
      <p>Não vendemos seus dados. Podemos compartilhá-los com autoridades quando houver obrigação legal ou ordem judicial.</p>

      <H>5. Transferência internacional</H>
      <p>
        Alguns provedores (como hospedagem e e-mail) podem processar dados fora do Brasil. Nesses casos, exigimos garantias contratuais de proteção compatíveis com a LGPD (art. 33).
      </p>

      <H>6. Por quanto tempo guardamos</H>
      <p>
        Mantemos os dados enquanto durar a relação contratual e depois pelo prazo necessário para cumprir obrigações legais, fiscais e de defesa em processos (em regra, até 5 anos após o término). Dados de acompanhamento podem ser eliminados antes, a seu pedido, salvo obrigação legal de guarda.
      </p>

      <H>7. Seus direitos (art. 18)</H>
      <p>
        Você pode pedir: confirmação de tratamento, acesso, correção, anonimização, bloqueio ou eliminação, portabilidade, informação sobre compartilhamentos, informação sobre a possibilidade de não consentir e <strong>revogação do consentimento</strong>. Escreva para {LEGAL.dpoEmail}. Respondemos em até 15 dias. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
      </p>

      <H>8. Segurança</H>
      <p>
        Usamos criptografia em trânsito (HTTPS), controle de acesso por perfil, isolamento de dados por usuário no banco e registro de ações administrativas. Nenhum sistema é totalmente imune, e em caso de incidente relevante comunicaremos você e a ANPD, nos termos da lei.
      </p>

      <H>9. Menores de idade</H>
      <p>O serviço é destinado a maiores de 18 anos. Não coletamos intencionalmente dados de menores.</p>

      <H>10. Mudanças nesta política</H>
      <p>Podemos atualizar este texto. Mudanças relevantes serão avisadas no site ou por e-mail, e a data acima será atualizada.</p>

      <p className="rounded-2xl border border-line bg-paper-deep/60 p-4 text-sm text-ink-soft">
        Em crise ou risco imediato, ligue para o CVV: 188 (24 horas, gratuito).
      </p>
    </LegalPage>
  );
}
