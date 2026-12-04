-- Dados extras do pagamento (link de cartão do gateway) e CPF mascarado na matrícula.
alter table public.payments add column if not exists invoice_url text;
alter table public.enrollments add column if not exists cpf_masked text;
-- Idempotência do webhook: um evento por (pagamento, tipo) já processado.
create table if not exists public.webhook_events (
  id text primary key,            -- id do evento no gateway
  payment_id uuid references public.payments (id) on delete cascade,
  event text not null,
  created_at timestamptz not null default now()
);
alter table public.webhook_events enable row level security;  -- sem políticas: só o servidor (chave secreta) acessa
grant all on public.webhook_events to service_role;
