-- Instituto Aurora — schema inicial.
-- Regras de acesso: cliente vê só o que é dele; psicanalista só os pacientes dele; admin vê tudo.
-- Escritas sensíveis (matrícula, pagamento, agendamento) passam pelo servidor com a chave secreta
-- (que ignora RLS) depois de validar as regras de negócio. O navegador só lê e grava o que está liberado abaixo.

create extension if not exists pgcrypto;

-- ───────────────────────── Perfis ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  email text not null,
  phone text,
  cpf_masked text,
  cpf_encrypted bytea,          -- criptografado no servidor (chave fora do banco)
  role text not null default 'cliente' check (role in ('cliente', 'terapeuta', 'admin')),
  created_at timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));

-- Cria o perfil quando alguém entra pela primeira vez (link mágico / código).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- ───────────────────────── Catálogo ─────────────────────────
create table public.tracks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  summary text not null default '',
  format text not null check (format in ('individual', 'casal')),
  accent text not null default '#1b5a49',
  sort int not null default 0
);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  track_id uuid not null references public.tracks (id),
  name text not null,
  tagline text not null default '',
  format text not null check (format in ('individual', 'casal')),
  audience text not null default '',
  objectives text[] not null default '{}',
  promise text not null default '',
  price_cents int not null check (price_cents >= 0),
  max_installments int not null default 12 check (max_installments between 1 and 12),
  session_minutes int not null default 50,
  active boolean not null default false,
  sort int not null default 0,
  icon text not null default 'sprout',
  draft boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.program_sessions_template (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  no int not null check (no between 1 and 30),
  theme text not null default '',
  goal text not null default '',
  task text not null default '',
  material text not null default '',
  unique (program_id, no)
);

create table public.therapists (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id) on delete set null,
  email text not null unique,   -- usado para ligar ao perfil no primeiro login
  name text not null,
  short text not null,
  bio text not null default '',
  focus text[] not null default '{}',
  weekdays int[] not null default '{1,2,3,4,5}',
  start_hour int not null default 10,
  end_hour int not null default 21,
  program_ids uuid[],           -- null = todos os programas
  active boolean not null default true
);

create table public.holidays (
  day date primary key,
  label text
);

-- is_public = pode ser lido sem login (ex.: horários, regras); o resto só admin/servidor.
create table public.settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false
);

-- ───────────────────────── Matrículas e pagamentos ─────────────────────────
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id),
  therapist_id uuid not null references public.therapists (id),
  client_id uuid references public.profiles (id),          -- preenchido quando a conta existe
  client_name text not null,
  client_email text not null,
  phone text,
  partner_id uuid references public.profiles (id),
  partner_name text,
  partner_email text,
  partner_status text check (partner_status in ('convidado', 'ativo')),
  status text not null default 'aguardando_pagamento'
    check (status in ('aguardando_pagamento', 'ativa', 'concluida', 'cancelada')),
  credits_total int not null default 8,
  credit_adjust int not null default 0,
  price_cents int not null,
  consent_version text not null,
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index enrollments_client_idx on public.enrollments (client_id);
create index enrollments_partner_idx on public.enrollments (partner_id);
create index enrollments_therapist_idx on public.enrollments (therapist_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  gateway text not null,
  method text not null check (method in ('pix', 'cartao', 'pix_direto')),
  amount_cents int not null,
  fee_cents int not null default 0,
  installments int not null default 1,
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovado', 'expirado', 'estornado', 'aguardando_confirmacao')),
  external_id text unique,
  pix_code text,
  webhook_payload jsonb,        -- fonte de verdade vem do webhook assinado
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- ───────────────────────── Agenda ─────────────────────────
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  therapist_id uuid not null references public.therapists (id),
  session_no int not null,
  starts_at timestamp not null,   -- horário local de Brasília, sem fuso
  status text not null default 'confirmado'
    check (status in ('aguardando_aprovacao', 'confirmado', 'realizado', 'falta', 'remarcado', 'cancelado')),
  meet_url text,
  calendar_event_id text,
  needs_approval boolean not null default false,
  created_at timestamptz not null default now()
);
-- Um psicanalista não pode ter dois encontros ativos no mesmo horário.
create unique index appointments_no_double_booking
  on public.appointments (therapist_id, starts_at)
  where status in ('aguardando_aprovacao', 'confirmado', 'realizado', 'falta');
create index appointments_enrollment_idx on public.appointments (enrollment_id);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('horario_noturno', 'pix_direto', 'remarcacao_fora_prazo')),
  ref_id uuid not null,
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  payload text,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado')),
  decided_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

-- ───────────────────────── Clínico ─────────────────────────
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  session_no int not null,
  mood int not null check (mood between 1 and 5),
  text text not null default '',
  task_answer text not null default '',
  risk boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.clinical_notes (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  session_no int not null,
  body_encrypted bytea not null,  -- criptografado no servidor
  created_at timestamptz not null default now()
);

create table public.risk_alerts (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  checkin_id uuid not null references public.checkins (id) on delete cascade,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.ai_summaries (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  session_no int not null,
  kind text not null check (kind in ('pre_sessao', 'pos_sessao', 'tarefa')),
  body text not null,
  approved_for_client boolean not null default false,  -- nunca mostrado ao cliente sem revisão
  created_at timestamptz not null default now()
);

-- ───────────────────────── Registros ─────────────────────────
create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

-- ───────────────────────── Funções de acesso (RLS) ─────────────────────────
create or replace function public.auth_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.auth_role() = 'admin', false)
$$;

-- O usuário logado é o cliente ou o(a) parceiro(a) desta matrícula.
create or replace function public.is_enrollment_member(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrollments e
    where e.id = eid and (e.client_id = auth.uid() or e.partner_id = auth.uid())
  )
$$;

-- O usuário logado é o(a) psicanalista desta matrícula.
create or replace function public.is_enrollment_therapist(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrollments e
    join public.therapists t on t.id = e.therapist_id
    where e.id = eid and t.profile_id = auth.uid()
  )
$$;

create or replace function public.can_see_enrollment(eid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.is_enrollment_member(eid) or public.is_enrollment_therapist(eid)
$$;

-- ───────────────────────── RLS ─────────────────────────
alter table public.profiles enable row level security;
alter table public.tracks enable row level security;
alter table public.programs enable row level security;
alter table public.program_sessions_template enable row level security;
alter table public.therapists enable row level security;
alter table public.holidays enable row level security;
alter table public.settings enable row level security;
alter table public.enrollments enable row level security;
alter table public.payments enable row level security;
alter table public.appointments enable row level security;
alter table public.approvals enable row level security;
alter table public.checkins enable row level security;
alter table public.clinical_notes enable row level security;
alter table public.risk_alerts enable row level security;
alter table public.ai_summaries enable row level security;
alter table public.email_log enable row level security;
alter table public.audit_log enable row level security;

-- Perfis: cada um vê o próprio; psicanalista vê os pacientes dele; admin vê todos.
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.is_admin()
  or exists (
    select 1 from public.enrollments e
    join public.therapists t on t.id = e.therapist_id
    where t.profile_id = auth.uid() and (e.client_id = profiles.id or e.partner_id = profiles.id)
  )
);
-- Atualiza o próprio perfil, mas nunca o papel (role).
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.auth_role());
create policy profiles_admin_all on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Catálogo público para leitura; escrita só do admin.
create policy tracks_read on public.tracks for select to anon, authenticated using (true);
create policy tracks_admin on public.tracks for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy programs_read on public.programs for select to anon, authenticated using (active or public.is_admin());
create policy programs_admin on public.programs for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy templates_read on public.program_sessions_template for select to anon, authenticated using (
  exists (select 1 from public.programs p where p.id = program_id and (p.active or public.is_admin()))
);
create policy templates_admin on public.program_sessions_template for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy therapists_read on public.therapists for select to anon, authenticated using (active or public.is_admin());
create policy therapists_admin on public.therapists for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy holidays_read on public.holidays for select to anon, authenticated using (true);
create policy holidays_admin on public.holidays for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy settings_read on public.settings for select to anon, authenticated using (is_public or public.is_admin());
create policy settings_admin on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Matrículas, pagamentos e agenda: leitura por quem participa; escrita pelo servidor.
create policy enrollments_select on public.enrollments for select to authenticated using (public.can_see_enrollment(id));
create policy enrollments_admin on public.enrollments for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy payments_select on public.payments for select to authenticated using (
  public.is_admin() or public.is_enrollment_member(enrollment_id)
);
create policy payments_admin on public.payments for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy appointments_select on public.appointments for select to authenticated using (public.can_see_enrollment(enrollment_id));
-- Psicanalista marca realizado/falta nos seus encontros.
create policy appointments_therapist_update on public.appointments for update to authenticated
  using (public.is_enrollment_therapist(enrollment_id)) with check (public.is_enrollment_therapist(enrollment_id));
create policy appointments_admin on public.appointments for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy approvals_admin on public.approvals for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Check-ins: individuais e privados. O parceiro NÃO lê o check-in do outro.
create policy checkins_select on public.checkins for select to authenticated using (
  author_id = auth.uid() or public.is_enrollment_therapist(enrollment_id) or public.is_admin()
);
create policy checkins_insert on public.checkins for insert to authenticated with check (
  author_id = auth.uid() and public.is_enrollment_member(enrollment_id)
);

-- Notas clínicas: só psicanalista da matrícula e admin.
create policy notes_select on public.clinical_notes for select to authenticated using (
  public.is_enrollment_therapist(enrollment_id) or public.is_admin()
);
create policy notes_insert on public.clinical_notes for insert to authenticated with check (
  author_id = auth.uid() and public.is_enrollment_therapist(enrollment_id)
);

create policy alerts_select on public.risk_alerts for select to authenticated using (
  public.is_enrollment_therapist(enrollment_id) or public.is_admin()
);
create policy alerts_update on public.risk_alerts for update to authenticated
  using (public.is_enrollment_therapist(enrollment_id) or public.is_admin())
  with check (public.is_enrollment_therapist(enrollment_id) or public.is_admin());

-- Resumos de IA: psicanalista e admin; o cliente só vê o que foi aprovado.
create policy ai_select on public.ai_summaries for select to authenticated using (
  public.is_enrollment_therapist(enrollment_id) or public.is_admin()
  or (approved_for_client and public.is_enrollment_member(enrollment_id))
);
create policy ai_write on public.ai_summaries for all to authenticated
  using (public.is_enrollment_therapist(enrollment_id) or public.is_admin())
  with check (public.is_enrollment_therapist(enrollment_id) or public.is_admin());

create policy email_log_admin on public.email_log for select to authenticated using (public.is_admin());
create policy audit_admin on public.audit_log for select to authenticated using (public.is_admin());
