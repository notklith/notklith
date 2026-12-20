-- Park/Stocks: slab ownership and weighted positions for tokenized ETF custody
CREATE TABLE park_positions (
  user_id uuid NOT NULL REFERENCES app_users(id),
  ticker text NOT NULL,
  quantity_micro bigint NOT NULL DEFAULT 0,
  cost_basis_cents bigint NOT NULL DEFAULT 0,
  last_updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ticker),
  CHECK (quantity_micro >= 0),
  CHECK (cost_basis_cents >= 0)
);

CREATE TABLE park_transactions (
  transaction_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id),
  ticker text NOT NULL,
  transaction_type text NOT NULL,
  quantity_micro bigint NOT NULL,
  price_cents_per_share bigint NOT NULL,
  total_cents bigint NOT NULL,
  fee_cents bigint NOT NULL DEFAULT 0,
  external_reference text,
  idempotency_key text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  CHECK (transaction_type IN ('buy', 'sell')),
  CHECK (status IN ('pending', 'settled', 'failed', 'cancelled')),
  CHECK (quantity_micro > 0),
  CHECK (price_cents_per_share > 0),
  CHECK (total_cents >= 0),
  CHECK (fee_cents >= 0)
);
CREATE INDEX park_transactions_user_id ON park_transactions (user_id, created_at DESC);
CREATE INDEX park_transactions_status ON park_transactions (status, created_at) WHERE status = 'pending';
CREATE INDEX park_transactions_ticker ON park_transactions (ticker, created_at DESC);
CREATE UNIQUE INDEX park_transactions_idempotency_key ON park_transactions (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
