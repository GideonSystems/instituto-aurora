-- Valor combinado por cliente (definido pela psicanalista ou pela administração) e cobranças avulsas por link.
alter table public.enrollments add column if not exists agreed_price_cents int
  check (agreed_price_cents is null or agreed_price_cents between 500 and 2000000);
alter table public.enrollments add column if not exists agreed_mode text not null default 'avulsa'
  check (agreed_mode in ('avulsa', 'mensal'));
-- Quantas consultas cada pagamento libera (por pagamento na avulsa, por mês na assinatura). A psicanalista escolhe.
alter table public.enrollments add column if not exists agreed_credits int not null default 1
  check (agreed_credits between 1 and 30);
alter table public.payments add column if not exists credits int not null default 1;
-- 'programa' = compra de um programa; 'cobranca' = cobrança avulsa de um cliente já existente (não muda a matrícula).
alter table public.payments add column if not exists kind text not null default 'programa'
  check (kind in ('programa', 'cobranca'));
