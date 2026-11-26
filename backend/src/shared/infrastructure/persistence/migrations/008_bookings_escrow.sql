-- 008 · Matching multi-estado, reserva atómica y Escrow (Fase 3)
-- Cierra las FKs diferidas de Fase 2 (trips.shipment_request_id).

CREATE TABLE IF NOT EXISTS shipment_requests (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipper_id            text COLLATE "C" NOT NULL REFERENCES shipper_profiles(rif),
  origin_plant_id       uuid REFERENCES shipper_plants(id),
  destination_plant_id  uuid REFERENCES shipper_plants(id),
  origin_point          geography(Point, 4326) NOT NULL,
  destination_point     geography(Point, 4326) NOT NULL,
  required_body_type    text NOT NULL
    CHECK (required_body_type IN ('CAVA','PLATAFORMA','GRANELERO','CHUTO','350','NPR','GANDOLA')),
  weight_kg             numeric(12,2) NOT NULL CHECK (weight_kg > 0),
  volume_m3             numeric(10,2),
  pickup_window_start   timestamptz NOT NULL,
  pickup_window_end     timestamptz NOT NULL,
  offered_price_usd     numeric(14,2) NOT NULL CHECK (offered_price_usd > 0),
  status                text NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','MATCHED','IN_PROGRESS','COMPLETED','CANCELLED')),
  matched_trip_id       uuid,
  published_at          timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_pickup_window CHECK (pickup_window_end > pickup_window_start)
);
CREATE INDEX IF NOT EXISTS idx_sr_origin ON shipment_requests USING GIST (origin_point);
CREATE INDEX IF NOT EXISTS idx_sr_destination ON shipment_requests USING GIST (destination_point);
CREATE INDEX IF NOT EXISTS idx_sr_open ON shipment_requests (pickup_window_end, published_at)
  WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_sr_body ON shipment_requests (required_body_type, weight_kg);

-- FKs diferidas desde Fase 2. Con guarda para que `applyMigrations` sea idempotente.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_trips_shipment_request') THEN
    ALTER TABLE trips ADD CONSTRAINT fk_trips_shipment_request
      FOREIGN KEY (shipment_request_id) REFERENCES shipment_requests(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_sr_matched_trip') THEN
    ALTER TABLE shipment_requests ADD CONSTRAINT fk_sr_matched_trip
      FOREIGN KEY (matched_trip_id) REFERENCES trips(id);
  END IF;
END
$$;

DROP TRIGGER IF EXISTS trg_shipment_requests_updated ON shipment_requests;
CREATE TRIGGER trg_shipment_requests_updated BEFORE UPDATE ON shipment_requests
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TABLE IF NOT EXISTS backhaul_bookings (
  id                            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id                       uuid NOT NULL REFERENCES trips(id),
  shipment_request_id           uuid NOT NULL REFERENCES shipment_requests(id),
  carrier_company_id            text COLLATE "C" NOT NULL REFERENCES carrier_companies(rif),
  shipper_id                    text COLLATE "C" NOT NULL REFERENCES shipper_profiles(rif),
  confirmation_mode             text NOT NULL CHECK (confirmation_mode IN ('UNIT_ASSIGNED','FLEET_POOL')),
  status                        text NOT NULL DEFAULT 'PENDING_ASSIGNMENT'
    CHECK (status IN ('PENDING_ASSIGNMENT','CONFIRMED','EXPIRED','CANCELLED')),
  fleet_assignment_deadline_at  timestamptz,
  confirmed_at                  timestamptz,
  cancelled_reason              text,
  receiver_pin_hash             text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_pool_deadline
    CHECK (confirmation_mode <> 'FLEET_POOL' OR fleet_assignment_deadline_at IS NOT NULL)
);
-- SEGUNDA LÍNEA DE DEFENSA contra doble reserva (además de FOR UPDATE).
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_live_booking_per_trip
  ON backhaul_bookings (trip_id) WHERE status IN ('PENDING_ASSIGNMENT','CONFIRMED');
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_live_booking_per_request
  ON backhaul_bookings (shipment_request_id) WHERE status IN ('PENDING_ASSIGNMENT','CONFIRMED');
DROP TRIGGER IF EXISTS trg_backhaul_bookings_updated ON backhaul_bookings;
CREATE TRIGGER trg_backhaul_bookings_updated BEFORE UPDATE ON backhaul_bookings
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TABLE IF NOT EXISTS escrow_ledger (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id            uuid NOT NULL UNIQUE REFERENCES backhaul_bookings(id),
  shipment_request_id   uuid NOT NULL UNIQUE REFERENCES shipment_requests(id),
  trip_id               uuid NOT NULL REFERENCES trips(id),
  carrier_company_id    text COLLATE "C" NOT NULL REFERENCES carrier_companies(rif),
  gross_amount_usd      numeric(14,2) NOT NULL CHECK (gross_amount_usd > 0),
  commission_bps        smallint NOT NULL CHECK (commission_bps BETWEEN 800 AND 1200),
  commission_amount_usd numeric(14,2) NOT NULL,
  advance_bps           smallint NOT NULL DEFAULT 3500 CHECK (advance_bps BETWEEN 0 AND 10000),
  advance_amount_usd    numeric(14,2) NOT NULL,
  net_payout_usd        numeric(14,2) NOT NULL,
  released_amount_usd   numeric(14,2) NOT NULL DEFAULT 0,
  status                text NOT NULL DEFAULT 'HELD' CHECK (status IN (
    'HELD','ADVANCE_RELEASED','DISPUTED_FROZEN','SECURITY_FROZEN','RELEASED','REFUNDED')),
  frozen_reason         text,
  frozen_at             timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_ledger_identity
    CHECK (net_payout_usd = gross_amount_usd - commission_amount_usd),
  CONSTRAINT chk_commission_sane
    CHECK (commission_amount_usd >= 0 AND commission_amount_usd < gross_amount_usd),
  CONSTRAINT chk_released_bounded
    CHECK (released_amount_usd >= 0 AND released_amount_usd <= net_payout_usd)
);
DROP TRIGGER IF EXISTS trg_escrow_ledger_updated ON escrow_ledger;
CREATE TRIGGER trg_escrow_ledger_updated BEFORE UPDATE ON escrow_ledger
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

-- Movimientos INMUTABLES: el saldo se reconstruye por suma, nunca se edita.
CREATE TABLE IF NOT EXISTS escrow_movements (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id         uuid NOT NULL REFERENCES escrow_ledger(id),
  movement_type     text NOT NULL CHECK (movement_type IN
    ('HOLD','ADVANCE_35PCT','FINAL_RELEASE','FREEZE','UNFREEZE','REFUND')),
  amount_usd        numeric(14,2) NOT NULL CHECK (amount_usd >= 0),
  balance_after_usd numeric(14,2) NOT NULL,
  reference         text,
  performed_by      text COLLATE "C" REFERENCES users(cedula),
  occurred_at       timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_escrow_movements_immutable ON escrow_movements;
CREATE TRIGGER trg_escrow_movements_immutable BEFORE UPDATE OR DELETE ON escrow_movements
  FOR EACH ROW EXECUTE FUNCTION fn_deny_mutation();

CREATE TABLE IF NOT EXISTS carrier_balances (
  company_rif   text COLLATE "C" PRIMARY KEY REFERENCES carrier_companies(rif),
  available_usd numeric(14,2) NOT NULL DEFAULT 0 CHECK (available_usd >= 0),
  pending_usd   numeric(14,2) NOT NULL DEFAULT 0 CHECK (pending_usd >= 0),
  currency      char(3) NOT NULL DEFAULT 'USD',
  updated_at    timestamptz NOT NULL DEFAULT now(),
  version       integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS balance_movements (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_rif           text COLLATE "C" NOT NULL REFERENCES carrier_companies(rif),
  movement_type         text NOT NULL CHECK (movement_type IN
    ('ADVANCE','FINAL_PAYOUT','WITHDRAWAL','ADJUSTMENT')),
  direction             text NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),
  amount_usd            numeric(14,2) NOT NULL CHECK (amount_usd > 0),
  balance_after_usd     numeric(14,2) NOT NULL,
  initiated_by          text COLLATE "C" NOT NULL REFERENCES users(cedula),
  company_role_at_time  text NOT NULL,
  escrow_movement_id    uuid REFERENCES escrow_movements(id),
  occurred_at           timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_balance_movements_immutable ON balance_movements;
CREATE TRIGGER trg_balance_movements_immutable BEFORE UPDATE OR DELETE ON balance_movements
  FOR EACH ROW EXECUTE FUNCTION fn_deny_mutation();

-- Prueba de entrega: guía firmada + hash del PIN del receptor (NUNCA texto plano).
CREATE TABLE IF NOT EXISTS delivery_proofs (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id            uuid NOT NULL UNIQUE REFERENCES backhaul_bookings(id),
  shipment_request_id   uuid NOT NULL REFERENCES shipment_requests(id),
  signed_guide_s3_url   text NOT NULL,
  receiver_pin_hash     text NOT NULL,
  receiver_name         text NOT NULL,
  receiver_tax_id       text,
  delivered_at          timestamptz NOT NULL,
  pod_verified_at       timestamptz NOT NULL,
  verified_by           text COLLATE "C" NOT NULL REFERENCES users(cedula),
  created_at            timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_delivery_proofs_immutable ON delivery_proofs;
CREATE TRIGGER trg_delivery_proofs_immutable BEFORE UPDATE OR DELETE ON delivery_proofs
  FOR EACH ROW EXECUTE FUNCTION fn_deny_mutation();
