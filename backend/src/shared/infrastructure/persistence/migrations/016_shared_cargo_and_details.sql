-- Detalles de carga (empresa emisora, direcciones, tipo de producto, cantidad)
-- y compartimiento restante / espacio compartido en ruta (LTL).

ALTER TABLE shipment_requests
  ADD COLUMN IF NOT EXISTS origin_address text,
  ADD COLUMN IF NOT EXISTS destination_address text,
  ADD COLUMN IF NOT EXISTS product_type text,
  ADD COLUMN IF NOT EXISTS cargo_quantity integer CHECK (cargo_quantity IS NULL OR cargo_quantity > 0),
  ADD COLUMN IF NOT EXISTS allow_shared_space boolean NOT NULL DEFAULT false;

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS shared_space_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shared_available_weight_kg numeric(12,2),
  ADD COLUMN IF NOT EXISTS shared_available_volume_m3 numeric(10,2);

CREATE TABLE IF NOT EXISTS shared_space_requests (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id             uuid NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  shipper_id          text COLLATE "C" NOT NULL REFERENCES shipper_profiles(rif) ON DELETE RESTRICT,
  origin_address      text,
  destination_address text,
  origin_point        geography(Point, 4326) NOT NULL,
  destination_point   geography(Point, 4326) NOT NULL,
  product_type        text NOT NULL,
  quantity            integer NOT NULL CHECK (quantity > 0),
  weight_kg           numeric(12,2) NOT NULL CHECK (weight_kg > 0),
  volume_m3           numeric(10,2),
  offered_price_usd   numeric(14,2) NOT NULL CHECK (offered_price_usd > 0),
  status              text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shared_space_requests_trip
  ON shared_space_requests (trip_id, status);

CREATE INDEX IF NOT EXISTS idx_trips_shared_space
  ON trips (shared_space_enabled)
  WHERE shared_space_enabled = true;
