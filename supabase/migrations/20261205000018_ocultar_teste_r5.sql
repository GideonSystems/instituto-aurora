-- Testes de pagamento concluídos: o programa interno de teste sai do site (fica oculto, com o histórico).
update public.programs set active = false where slug = 'teste-r5';
