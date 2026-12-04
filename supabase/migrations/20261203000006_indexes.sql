-- Índices para as consultas do checkout, do webhook e do vínculo de login.
create index if not exists payments_external_idx on public.payments (external_id);
create index if not exists payments_enrollment_idx on public.payments (enrollment_id);
create index if not exists enrollments_client_email_idx on public.enrollments (lower(client_email));
create index if not exists enrollments_partner_email_idx on public.enrollments (lower(partner_email));
create index if not exists therapists_short_idx on public.therapists (lower(short));
