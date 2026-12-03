-- Regras de agenda e taxas são lidas pelo checkout e pela agenda (sem dado sensível). A chave Pix continua privada.
update public.settings set is_public = true where key in (
  'lateRescheduleNeedsApproval','pixFeePct','cardFeeBasePct','cardFeePerInstallmentPct','pixDirectNeedsApproval'
);
