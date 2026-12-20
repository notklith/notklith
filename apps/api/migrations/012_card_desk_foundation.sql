CREATE TABLE card_desk_quotes (
  quote_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id),
  payer uuid NOT NULL REFERENCES cards(id),
  card_ref text NOT NULL,
  delivery_hash text NOT NULL CHECK (delivery_hash ~ '^0x[0-9a-f]{64}$'),
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  fee_cents bigint NOT NULL CHECK (fee_cents >= 0 AND fee_cents <= amount_cents / 40),
  partner_fee_cents bigint NOT NULL CHECK (partner_fee_cents >= 0),
  kind text NOT NULL CHECK (kind IN ('new_card', 'refill', 'rolling_next', 'bill_card_refill')),
  expires_at timestamptz NOT NULL,
  terms_hash text NOT NULL CHECK (terms_hash ~ '^0x[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE INDEX card_desk_quotes_user_created ON card_desk_quotes (user_id, created_at DESC);

CREATE TABLE card_desk_loads (
  load_id uuid PRIMARY KEY,
  quote_id uuid NOT NULL UNIQUE REFERENCES card_desk_quotes(quote_id),
  user_id uuid NOT NULL REFERENCES app_users(id),
  status text NOT NULL CHECK (status IN ('ESCROWED', 'ACCEPTED', 'SETTLED', 'REFUNDED')),
  accepted_at timestamptz,
  accept_by timestamptz NOT NULL,
  refund_after timestamptz NOT NULL,
  outcome_at timestamptz,
  created_at timestamptz NOT NULL,
  CHECK ((status = 'ESCROWED' AND accepted_at IS NULL AND outcome_at IS NULL)
      OR (status = 'ACCEPTED' AND accepted_at IS NOT NULL AND outcome_at IS NULL)
      OR (status IN ('SETTLED', 'REFUNDED') AND outcome_at IS NOT NULL))
);

CREATE INDEX card_desk_loads_user_created ON card_desk_loads (user_id, created_at DESC);
