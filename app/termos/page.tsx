import Link from "next/link";
import { H, LegalPage } from "@/components/Legal";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Termos de Uso" };

export default function Termos() {
  return (
    <LegalPage title="Termos de Uso" updated={LEGAL.updated}>
      <p>
        Ao contratar um programa do Instituto Aurora ({LEGAL.company}, CNPJ {LEGAL.cnpj}), você concorda com estes termos e com a{" "}
        <Link href="/privacidade" className="underline">Política de Privacidade</Link>.
      </p>

      <H>1. O serviço</H>
      <p>
        Programas terapêuticos de 8 encontros, realizados on-line por videochamada com psicanalistas, com tarefas entre as sessões. O serviço é de acompanhamento psicanalítico e <strong>não substitui</strong> atendimento médico, psiquiátrico ou de emergência. Em crise ou risco imediato, ligue para o CVV (188) ou procure o pronto-atendimento mais próximo.
      </p>

      <H>2. Cadastro e elegibilidade</H>
      <p>O serviço é para maiores de 18 anos. Você deve informar dados verdadeiros. O acesso é feito por código enviado ao e-mail usado na compra; não compartilhe esse código.</p>

      <H>3. Preço e pagamento</H>
      <p>
        O preço é o exibido no momento da compra. O Pix à vista tem o desconto informado no site. No cartão de crédito, o valor é dividido em até 12 mensalidades sem juros, cobradas uma por mês; a cobrança termina sozinha depois da última mensalidade. Os pagamentos são processados pelo Mercado Pago. Os encontros são liberados após a confirmação do pagamento.
      </p>

      <H>4. Agendamento, remarcação e faltas</H>
      <p>
        Você agenda os encontros na própria plataforma. É possível remarcar ou cancelar até 24 horas antes, e o crédito volta à sua jornada. Depois desse prazo, a remarcação é analisada pela equipe. Faltas sem aviso podem consumir o crédito do encontro.
      </p>

      <H>5. Direito de arrependimento e reembolso</H>
      <p>
        Por ser contratação a distância, você pode desistir em até <strong>7 dias</strong> corridos da compra (Código de Defesa do Consumidor, art. 49), com devolução do valor pago. Se já houve encontros realizados, o valor desses encontros é descontado proporcionalmente. Para pedir, escreva para {LEGAL.dpoEmail}.
      </p>

      <H>6. Sigilo e uso adequado</H>
      <p>
        Os atendimentos são confidenciais. É proibido gravar, divulgar ou compartilhar sessões e materiais sem autorização. O Instituto pode encerrar o acesso em caso de uso indevido ou conduta que desrespeite a equipe.
      </p>

      <H>7. Propriedade intelectual</H>
      <p>Textos, programas, materiais e marca são do Instituto Aurora e não podem ser copiados ou revendidos.</p>

      <H>8. Responsabilidade</H>
      <p>
        Fazemos o possível para manter o serviço disponível, mas ele pode ter interrupções por manutenção ou falhas de terceiros (internet, videochamada, gateway). Resultados do acompanhamento dependem do envolvimento de cada pessoa e não são garantidos.
      </p>

      <H>9. Lei e foro</H>
      <p>Estes termos seguem a lei brasileira. Fica eleito o foro do domicílio do consumidor para dirimir conflitos.</p>

      <H>10. Contato</H>
      <p>Dúvidas, reclamações e pedidos sobre seus dados: {LEGAL.dpoEmail}.</p>
    </LegalPage>
  );
}
