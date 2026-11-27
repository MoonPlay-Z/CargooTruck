-- 019 · Driver notifications table

CREATE TYPE notification_type AS ENUM ('RETURN_EMPTY', 'AVAILABLE_SHIPMENT');

CREATE TABLE IF NOT EXISTS driver_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id text NOT NULL REFERENCES users(cedula),
  type notification_type NOT NULL,
  payload jsonb NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Index for fast retrieval of unread notifications per driver
CREATE INDEX IF NOT EXISTS idx_driver_notifications_unread ON driver_notifications (driver_id) WHERE is_read = false;

-- Trigger to delete old notifications (optional, e.g., keep 90 days)
-- CREATE OR REPLACE FUNCTION prune_driver_notifications() RETURNS trigger AS $$
-- BEGIN
--   DELETE FROM driver_notifications WHERE created_at < now() - interval '90 days';
--   RETURN NULL;
-- END;
-- $$ LANGUAGE plpgsql;
--
-- CREATE TRIGGER trg_prune_driver_notifications
--   AFTER INSERT ON driver_notifications
--   EXECUTE FUNCTION prune_driver_notifications();
