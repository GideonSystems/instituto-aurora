-- Registro de cada encontro: transcrição (criptografada), resumo da psicanalista (criptografado) e resumo do paciente.
create table if not exists public.session_records (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique references public.appointments (id) on delete cascade,
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  session_no int not null,
  source text not null default 'colado',
  consent boolean not null default false,
  transcript_encrypted bytea,
  summary_therapist_encrypted bytea,
  summary_client text,
  client_released boolean not null default false,
  ai_generated boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists session_records_enrollment_idx on public.session_records (enrollment_id);
-- Sem políticas: só o servidor (service_role) lê e escreve, sempre depois de checar permissão.
alter table public.session_records enable row level security;
grant all on public.session_records to service_role;
