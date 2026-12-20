-- Card Desk partner integration: store partner reference and settlement timestamp
ALTER TABLE card_desk_loads ADD COLUMN partner_reference text;
ALTER TABLE card_desk_loads ADD COLUMN partner_settled_at timestamptz;
ALTER TABLE card_desk_loads ADD CONSTRAINT card_desk_loads_partner_reference_check
  CHECK ((status = 'SETTLED' AND partner_reference IS NOT NULL AND partner_settled_at IS NOT NULL) OR
         (status = 'REFUNDED' AND partner_settled_at IS NULL) OR
         (status IN ('ESCROWED', 'ACCEPTED') AND partner_reference IS NULL AND partner_settled_at IS NULL));
