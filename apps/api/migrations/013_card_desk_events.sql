-- Only transitions observed from this migration forward are recorded. Do not invent earlier events.
CREATE TABLE card_desk_events (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  load_id uuid NOT NULL REFERENCES card_desk_loads(load_id),
  from_status text,
  to_status text NOT NULL,
  reason text NOT NULL,
  occurred_at timestamptz NOT NULL,
  UNIQUE (load_id, to_status),
  CHECK (
    (reason = 'load_created' AND from_status IS NULL AND to_status = 'ESCROWED') OR
    (reason = 'load_accepted' AND from_status IS NOT NULL AND from_status = 'ESCROWED' AND to_status = 'ACCEPTED') OR
    (reason = 'partner_settled' AND from_status IS NOT NULL AND from_status = 'ACCEPTED' AND to_status = 'SETTLED') OR
    (reason = 'partner_failed' AND from_status IS NOT NULL AND from_status = 'ACCEPTED' AND to_status = 'REFUNDED') OR
    (reason = 'accept_timeout' AND from_status IS NOT NULL AND from_status = 'ESCROWED' AND to_status = 'REFUNDED') OR
    (reason = 'outcome_timeout' AND from_status IS NOT NULL AND from_status = 'ACCEPTED' AND to_status = 'REFUNDED')
  )
);
CREATE INDEX card_desk_events_load_seq ON card_desk_events (load_id, seq);
