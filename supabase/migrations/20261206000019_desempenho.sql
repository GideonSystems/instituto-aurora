-- Desempenho: índices para as consultas que a plataforma faz o tempo todo (conferidos com EXPLAIN),
-- tentativas de envio de e-mail (fila com nova tentativa) e medições reais de velocidade (Core Web Vitals).

-- /api/me busca tudo de cada matrícula por enrollment_id (a cada 20s para quem está logado).
create index if not exists checkins_enrollment_idx on public.checkins (enrollment_id);
create index if not exists clinical_notes_enrollment_idx on public.clinical_notes (enrollment_id);
create index if not exists risk_alerts_enrollment_idx on public.risk_alerts (enrollment_id);
-- Agenda: horários ocupados de cada psicanalista a partir de hoje.
create index if not exists appointments_therapist_start_idx on public.appointments (therapist_id, starts_at);
-- Listas do admin, sempre da mais nova para a mais antiga.
create index if not exists enrollments_created_idx on public.enrollments (created_at desc);
create index if not exists approvals_created_idx on public.approvals (created_at desc);
create index if not exists email_log_created_idx on public.email_log (created_at desc);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
-- Rotina diária: cobranças pendentes e e-mails a reenviar.
create index if not exists payments_pending_idx on public.payments (created_at) where status = 'pendente';

alter table public.email_log add column if not exists attempts int not null default 0;
create index if not exists email_log_retry_idx on public.email_log (created_at) where sent_at is null and error is not null;

create table if not exists public.web_vitals (
  id bigserial primary key,
  name text not null,           -- LCP, INP, CLS, FCP, TTFB
  value double precision not null,
  rating text,                  -- good | needs-improvement | poor
  path text not null,
  device text,                  -- mobile | desktop
  created_at timestamptz not null default now()
);
create index if not exists web_vitals_created_idx on public.web_vitals (created_at desc, name);
alter table public.web_vitals enable row level security;
