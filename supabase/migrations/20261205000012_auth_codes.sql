-- Login próprio: código de 6 dígitos por e-mail (guardamos só o hash).
create table if not exists public.auth_codes (
  email text primary key,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  sent_at timestamptz not null default now()
);
alter table public.auth_codes enable row level security;
grant all on public.auth_codes to service_role;
