-- O link do Meet NÃO pode ficar na tabela pública de psicanalistas. Tabela privada: só admin (e o servidor).
alter table public.therapists drop column if exists meet_url;
create table if not exists public.therapist_private (
  therapist_id uuid primary key references public.therapists (id) on delete cascade,
  meet_url text
);
alter table public.therapist_private enable row level security;
create policy therapist_private_admin on public.therapist_private for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.therapist_private to authenticated;
grant all on public.therapist_private to service_role;
