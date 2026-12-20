-- Card Desk partner webhooks: durable processing with at-least-once delivery
CREATE TABLE card_desk_partner_webhooks (
  webhook_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  load_id uuid NOT NULL REFERENCES card_desk_loads(load_id),
  event_type text NOT NULL,
  partner_reference text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL,
  processed_at timestamptz,
  processing_error text,
  retry_count int NOT NULL DEFAULT 0,
  CHECK (event_type IN ('refill_succeeded', 'refill_failed', 'refund_completed'))
);
CREATE INDEX card_desk_partner_webhooks_load_id ON card_desk_partner_webhooks (load_id);
CREATE INDEX card_desk_partner_webhooks_pending ON card_desk_partner_webhooks (received_at) WHERE processed_at IS NULL;
