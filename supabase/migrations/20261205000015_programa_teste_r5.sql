-- Programa interno de teste: cobrança real de R$ 5,00 (1x) para conferir Pix/cartão, webhook e liberação.
-- Pode ser ocultado ou excluído no painel (Programas).
insert into public.programs (slug, track_id, name, tagline, format, audience, objectives, promise, price_cents, max_installments, session_minutes, active, sort, icon, draft)
select 'teste-r5', t.id, 'Teste de Pagamento', 'Programa interno de teste.', 'individual', 'Teste interno', '{}', 'Teste', 500, 1, 50, true, 99, 'sparkles', false
from public.tracks t
order by t.sort
limit 1
on conflict (slug) do update set price_cents = 500, max_installments = 1, active = true;

insert into public.program_sessions_template (program_id, no, theme, goal, task, material)
select p.id, 1, 'Encontro de teste', 'Conferir pagamento, agenda e prontuário.', '', ''
from public.programs p
where p.slug = 'teste-r5'
on conflict (program_id, no) do nothing;
