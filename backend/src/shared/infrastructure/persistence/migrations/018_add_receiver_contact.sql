-- 018 · Add receiver contact to shipment_requests

ALTER TABLE shipment_requests
  ADD COLUMN IF NOT EXISTS receiver_contact text;

-- Optional: add index if needed for search
-- CREATE INDEX IF NOT EXISTS idx_sr_receiver_contact ON shipment_requests (receiver_contact);
