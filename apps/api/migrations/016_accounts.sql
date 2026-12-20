-- Account abstraction: track deployment state and recovery configuration per user
CREATE TABLE accounts (
  user_id uuid PRIMARY KEY REFERENCES app_users(id),
  account_type text NOT NULL,
  factory_address text,
  deployed_address text,
  chain_id bigint,
  deployed_at timestamptz,
  nonce bigint NOT NULL DEFAULT 0,
  guardian_addresses jsonb,
  recovery_threshold int,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (account_type IN ('eoa', 'kernel_ecdsa', 'kernel_passkey')),
  CHECK ((account_type = 'eoa' AND factory_address IS NULL AND deployed_address IS NOT NULL) OR
         (account_type != 'eoa' AND factory_address IS NOT NULL)),
  CHECK ((deployed_address IS NULL AND deployed_at IS NULL AND chain_id IS NULL) OR
         (deployed_address IS NOT NULL AND deployed_at IS NOT NULL AND chain_id IS NOT NULL))
);
CREATE INDEX accounts_deployed_address ON accounts (deployed_address) WHERE deployed_address IS NOT NULL;
CREATE INDEX accounts_chain_id ON accounts (chain_id) WHERE chain_id IS NOT NULL;
