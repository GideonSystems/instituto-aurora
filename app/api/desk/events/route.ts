import { timingSafeEqual } from "node:crypto";
import { pgPool } from "@/lib/server/db";

/**
 * Eventos do Instituto para as notificações do Desk Aurora (PC e celular da equipe).
 * O Desk pergunta a cada poucos segundos "o que aconteceu desde X?" com a chave DESK_EVENTS_SECRET.
 *
 * Dados de saúde nunca saem daqui: a notificação aparece na tela bloqueada do celular, então
 * diz só QUEM e O QUÊ ("Mensagem de Ana na jornada"), nunca o conteúdo da mensagem ou do registro.
 * A rota lê o cabeçalho da requisição, então nunca é guardada em cache.
 */

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://centralaurora.com.br").replace(/\/$/, "");
const UUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*$/i;
const MAX = 100;

type Kind = "venda" | "matricula" | "agenda" | "mensagem" | "risco" | "pagamento";
type DeskEvent = { id: string; at: string; kind: Kind; title: string; body: string; url: string };

/** Ações do registro que viram notificação, com o texto e para onde o clique leva. */
const ACTIONS: Record<string, { kind: Kind; title: string; section: string }> = {
  pagamento_aprovado: { kind: "venda", title: "Pagamento aprovado", section: "pagamentos" },
  cobranca_paga: { kind: "venda", title: "Cobrança paga", section: "pagamentos" },
  mensalidade_aprovada: { kind: "venda", title: "Mensalidade paga", section: "pagamentos" },
  assinatura_criada: { kind: "venda", title: "Nova assinatura no cartão", section: "pagamentos" },
  mensalidade_recusada: { kind: "pagamento", title: "Mensalidade recusada", section: "pagamentos" },
  mensalidade_estornada: { kind: "pagamento", title: "Mensalidade estornada", section: "pagamentos" },
  cobranca_estornada: { kind: "pagamento", title: "Cobrança estornada", section: "pagamentos" },
  estorno: { kind: "pagamento", title: "Estorno", section: "pagamentos" },
  assinatura_cancelada: { kind: "pagamento", title: "Assinatura cancelada", section: "pagamentos" },
  agendamento: { kind: "agenda", title: "Novo agendamento", section: "agenda" },
  remarcacao: { kind: "agenda", title: "Encontro remarcado", section: "agenda" },
  remarcacao_pedida: { kind: "agenda", title: "Pedido de remarcação", section: "aprovacoes" },
  cancelamento: { kind: "agenda", title: "Encontro cancelado", section: "agenda" },
  convite_parceiro: { kind: "matricula", title: "Parceiro convidado", section: "matriculas" },
};

function authorized(req: Request): boolean {
  const secret = process.env.DESK_EVENTS_SECRET || "";
  const given = req.headers.get("x-desk-secret") || "";
  if (secret.length < 24 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

/** O banco deste site devolve datas como texto; aceita os dois. */
const iso = (value: Date | string) => new Date(value).toISOString();
const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const first = (name: string) => (name || "").trim().split(/\s+/).slice(0, 2).join(" ");

export async function GET(req: Request) {
  if (!authorized(req)) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const parsed = new Date(url.searchParams.get("since") || "");
  // Sem cursor (primeira vez), começa de agora: não dispara o histórico inteiro.
  const since = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const pool = pgPool();

  const [audit, enrollments, messages, risks] = await Promise.all([
    pool.query<{ id: string; at: Date | string; action: string; actor: string; detail: string }>(
      `select id, created_at at, action, actor, detail from audit_log
       where created_at > $1 and action = any($2) order by created_at limit ${MAX}`,
      [since, Object.keys(ACTIONS)],
    ),
    pool.query<{ id: string; at: Date | string; client_name: string; program: string; price_cents: number; agreed_price_cents: number | null; therapist: string | null }>(
      `select e.id, e.created_at at, e.client_name, p.name program, e.price_cents, e.agreed_price_cents, t.short therapist
       from enrollments e join programs p on p.id = e.program_id left join therapists t on t.id = e.therapist_id
       where e.created_at > $1 and p.slug <> 'atendimento-anterior' order by e.created_at limit ${MAX}`,
      [since],
    ),
    pool.query<{ id: string; at: Date | string; client_name: string; therapist: string | null }>(
      `select m.id, m.created_at at, e.client_name, t.short therapist
       from messages m join enrollments e on e.id = m.enrollment_id left join therapists t on t.id = e.therapist_id
       where m.created_at > $1 and m.author_role = 'cliente' order by m.created_at limit ${MAX}`,
      [since],
    ),
    pool.query<{ id: string; at: Date | string; client_name: string }>(
      `select r.id, r.created_at at, e.client_name from risk_alerts r join enrollments e on e.id = r.enrollment_id
       where r.created_at > $1 order by r.created_at limit ${MAX}`,
      [since],
    ),
  ]);

  // O registro guarda o id da matrícula no fim do detalhe: troca pelo nome do cliente.
  const ids = [...new Set(audit.rows.map((r) => UUID.exec(r.detail)?.[1]).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const found = await pool.query<{ id: string; client_name: string }>("select id, client_name from enrollments where id = any($1::uuid[])", [ids]);
    for (const row of found.rows) names.set(row.id, row.client_name);
  }

  const events: DeskEvent[] = [
    ...audit.rows.map((r) => {
      const meta = ACTIONS[r.action]!;
      const enrollment = UUID.exec(r.detail)?.[1];
      const who = enrollment ? names.get(enrollment) : null;
      const amount = /R\$\s?[\d.,]+/.exec(r.detail)?.[0];
      const body = [who ? first(who) : null, amount, r.actor && !/checkout|mercado|asaas|webhook|sistema|cron/i.test(r.actor) ? `por ${r.actor}` : null]
        .filter(Boolean)
        .join(" · ");
      return { id: `a:${r.id}`, at: iso(r.at), kind: meta.kind, title: meta.title, body: body || "Veja os detalhes no painel.", url: `${SITE}/admin/${meta.section}` };
    }),
    ...enrollments.rows.map((r) => {
      const value = r.agreed_price_cents ?? (r.price_cents || null);
      return {
        id: `e:${r.id}`,
        at: iso(r.at),
        kind: "matricula" as const,
        title: "Nova matrícula",
        body: [first(r.client_name), r.program, value ? brl(value) : null, r.therapist ? `com ${r.therapist}` : null].filter(Boolean).join(" · "),
        url: `${SITE}/admin/matriculas`,
      };
    }),
    ...messages.rows.map((r) => ({
      id: `m:${r.id}`,
      at: iso(r.at),
      kind: "mensagem" as const,
      title: `Mensagem de ${first(r.client_name)}`,
      body: r.therapist ? `Nova mensagem na jornada, para ${r.therapist}.` : "Nova mensagem na jornada.",
      url: `${SITE}/terapeuta`,
    })),
    ...risks.rows.map((r) => ({
      id: `r:${r.id}`,
      at: iso(r.at),
      kind: "risco" as const,
      title: "Alerta de risco",
      body: `${first(r.client_name)} precisa de atenção agora.`,
      url: `${SITE}/terapeuta`,
    })),
  ]
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(0, MAX);

  return Response.json({ events, now: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
