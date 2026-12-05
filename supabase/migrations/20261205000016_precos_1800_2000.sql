-- Novos preços: individuais R$ 1.800,00 e casais R$ 2.000,00, em até 12x (juros do cartão repassados ao cliente).
-- Pix com 10% de desconto. O programa interno de teste (teste-r5) não muda.
update public.programs set price_cents = 180000, max_installments = 12 where format = 'individual' and slug <> 'teste-r5';
update public.programs set price_cents = 200000, max_installments = 12 where format = 'casal';
insert into public.settings (key, value, is_public) values ('pixDiscountPct', '10'::jsonb, true), ('passFee', 'true'::jsonb, true)
on conflict (key) do update set value = excluded.value, is_public = true;
