-- Canal de dúvidas (cliente <-> psicanalista), link do Meet por psicanalista e alertas de risco vindos de mensagens.
alter table public.therapists add column if not exists meet_url text;

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  member_id uuid not null references public.profiles (id),      -- de quem é a conversa (o cliente ou o parceiro)
  author_id uuid not null references public.profiles (id),
  author_role text not null check (author_role in ('cliente', 'terapeuta')),
  body text not null check (char_length(body) between 1 and 4000),
  risk boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists messages_thread_idx on public.messages (enrollment_id, member_id, created_at);

alter table public.risk_alerts alter column checkin_id drop not null;
alter table public.risk_alerts add column if not exists message_id uuid references public.messages (id) on delete cascade;

-- Só o servidor (chave secreta) lê e escreve; o app valida quem pede antes.
alter table public.messages enable row level security;
grant all on public.messages to service_role;
