-- 003 · Outbox transaccional + registro de migraciones

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename   text PRIMARY KEY,
  checksum   text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type text NOT NULL,
  aggregate_id   text NOT NULL,          -- los agregados usan PK naturales (cedula/rif/placa)
  event_name     text NOT NULL,
  payload        jsonb NOT NULL,
  tenant_id      text COLLATE "C",      -- RIF del tenant
  trace_id       uuid,
  occurred_at    timestamptz NOT NULL DEFAULT now(),
  published_at   timestamptz,
  attempts       smallint NOT NULL DEFAULT 0,
  last_error     text
);
CREATE INDEX IF NOT EXISTS idx_outbox_pending
  ON outbox_events (occurred_at, id) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS processed_events (
  consumer_name text NOT NULL,
  event_id      uuid NOT NULL REFERENCES outbox_events(id) ON DELETE CASCADE,
  processed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer_name, event_id)
);
