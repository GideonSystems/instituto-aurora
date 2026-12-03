-- Permissões de tabela. A RLS (migration 1) decide QUAIS linhas; o GRANT decide se o papel pode tocar na tabela.
-- Sem estes grants, nem o catálogo público carrega. Cada tabela só recebe o mínimo necessário.

grant usage on schema public to anon, authenticated, service_role;

-- Visitante (sem login): somente leitura do catálogo e das regras públicas.
grant select on public.tracks, public.programs, public.program_sessions_template,
  public.therapists, public.holidays, public.settings to anon;

-- Logado: as políticas de RLS limitam linha a linha o que cada papel enxerga ou altera.
grant select, insert, update, delete on
  public.profiles, public.tracks, public.programs, public.program_sessions_template,
  public.therapists, public.holidays, public.settings, public.enrollments, public.payments,
  public.appointments, public.approvals, public.checkins, public.clinical_notes,
  public.risk_alerts, public.ai_summaries
to authenticated;
grant select on public.email_log, public.audit_log to authenticated;

-- Servidor (chave secreta): acesso total; ignora RLS por definição.
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- As funções de RLS precisam ser executáveis por quem consulta.
grant execute on function public.auth_role(), public.is_admin(), public.is_enrollment_member(uuid),
  public.is_enrollment_therapist(uuid), public.can_see_enrollment(uuid) to anon, authenticated;
