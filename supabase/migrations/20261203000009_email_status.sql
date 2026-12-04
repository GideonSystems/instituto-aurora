alter table public.email_log add column if not exists sent_at timestamptz;
alter table public.email_log add column if not exists error text;
