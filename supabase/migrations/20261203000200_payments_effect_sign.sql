-- The sign of payments.effect_cents is tied to the kind (F3 of the L19 financial review).
-- Every writer (payments_record, refund_payment, reverse_payment, payments_record_gateway) already follows it:
--   receipt  effect_cents =  amount_cents
--   refund   effect_cents = -amount_cents
--   reversal effect_cents = +-amount_cents (it undoes its original: the opposite of the original effect)
-- A row that broke the rule would change the received total without matching its amount, and the L19 limits
-- (which measure amount_cents) would not see it.
--
-- BEFORE APPLYING ON A REMOTE DATABASE: payments is immutable, so a violating row would abort this migration.
-- Run first, expecting zero rows:
--   select id from public.payments
--    where not ((kind = 'receipt' and effect_cents = amount_cents)
--            or (kind = 'refund' and effect_cents = -amount_cents)
--            or (kind = 'reversal' and abs(effect_cents) = amount_cents));

-- NOT VALID then VALIDATE keeps the intent of a short exclusive lock; inside one migration transaction the first
-- statement's lock is held until commit, so the pre-check above stays mandatory. The sign opposite to the original
-- of a reversal needs a lookup of another row and cannot be a CHECK; the writers (reverse_payment) enforce it.
alter table public.payments
  add constraint payments_effect_sign_check check (
    (kind = 'receipt' and effect_cents = amount_cents)
    or (kind = 'refund' and effect_cents = -amount_cents)
    or (kind = 'reversal' and abs(effect_cents) = amount_cents)) not valid;

alter table public.payments validate constraint payments_effect_sign_check;
