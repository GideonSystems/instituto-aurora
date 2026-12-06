-- Link de matrícula: a psicanalista define o valor e o cliente abre o link para preencher a ficha e pagar.
create table if not exists public.enrollment_invites (
  id uuid primary key default gen_random_uuid(),
  therapist_id uuid not null references public.therapists (id),
  created_by text not null default '',
  agreed_price_cents int not null check (agreed_price_cents between 500 and 2000000),
  agreed_mode text not null default 'avulsa' check (agreed_mode in ('avulsa', 'mensal')),
  agreed_credits int not null default 1 check (agreed_credits between 1 and 30),
  note text not null default '',
  expires_at timestamptz not null default now() + interval '14 days',
  enrollment_id uuid references public.enrollments (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.enrollment_invites enable row level security;

-- Programa interno (não aparece no site) que recebe as matrículas feitas por link.
insert into public.programs (slug, track_id, name, tagline, format, price_cents, active, sort, icon, draft)
select 'atendimento-individual', (select id from public.tracks order by sort limit 1), 'Atendimento individual',
  'Atendimento com valor combinado com a sua psicanalista.', 'individual', 0, false, 998, 'sprout', false
where not exists (select 1 from public.programs where slug = 'atendimento-individual');

-- Atendimento avulso: cada crédito é uma consulta. O modelo tem 60 consultas, para os créditos nunca acabarem a vaga de agendar.
insert into public.program_sessions_template (program_id, no, theme, goal, task, material)
select p.id, n, 'Consulta ' || n, '', '', ''
from public.programs p, generate_series(1, 60) n
where p.slug in ('atendimento-individual', 'atendimento-anterior')
  and not exists (select 1 from public.program_sessions_template t where t.program_id = p.id and t.no = n);
