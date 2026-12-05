-- Login com CPF ou e-mail e senha.
-- A senha nunca é guardada: só o hash scrypt. O CPF entra como HMAC (não dá para recuperar o número).
create table if not exists public.logins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  cpf_hash text unique,
  password_hash text,
  email_verified boolean not null default false,
  failed int not null default 0,
  locked_until timestamptz,
  reset_until timestamptz,
  updated_at timestamptz not null default now()
);

-- Links de uso único para criar ou trocar a senha (gerados pela administração).
create table if not exists public.password_tokens (
  token_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.logins enable row level security;
alter table public.password_tokens enable row level security;
grant all on public.logins to service_role;
grant all on public.password_tokens to service_role;
