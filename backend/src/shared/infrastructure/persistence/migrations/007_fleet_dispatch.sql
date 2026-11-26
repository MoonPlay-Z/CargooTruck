-- 007 · Viajes ONE_WAY / BACKHAUL y trinomio auditable (Fase 2)
-- Nota: `shipment_request_id` se crea SIN FK; Fase 3 añadirá la restricción
-- cuando exista `shipment_requests` (mismo patrón que el plan 020_fks).

CREATE TABLE IF NOT EXISTS trips (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  carrier_company_id      text COLLATE "C" NOT NULL REFERENCES carrier_companies(rif),
  vehicle_id              text COLLATE "C" REFERENCES vehicles(plate),
  trailer_id              text COLLATE "C" REFERENCES trailers(plate),
  driver_id               uuid REFERENCES carrier_company_members(id),
  parent_trip_id          uuid REFERENCES trips(id),
  shipment_request_id     uuid,
  trip_type               text NOT NULL CHECK (trip_type IN ('ONE_WAY','BACKHAUL')),
  origin_point            geography(Point, 4326) NOT NULL,
  destination_point       geography(Point, 4326) NOT NULL,
  route_corridor          geography(LineString, 4326) NOT NULL,
  max_detour_km           numeric(6,2) NOT NULL DEFAULT 35.00 CHECK (max_detour_km > 0),
  -- Enum canónico ÚNICO fijado en Fase 0 (AVAILABLE→AVAILABLE_IDLE).
  status                  text NOT NULL DEFAULT 'AVAILABLE_IDLE' CHECK (status IN (
    'AVAILABLE_IDLE','EN_ROUTE_TO_PICKUP','AT_PICKUP_LOADING','IN_TRANSIT',
    'PAUSED_ROUTINE','PAUSED_INCIDENT','AT_DELIVERY_UNLOADING','SECURITY_ALERT',
    'OUT_OF_SERVICE','DELIVERED','CANCELLED_BY_INCIDENT')),
  start_at                timestamptz NOT NULL,
  original_eta            timestamptz NOT NULL,
  adjusted_eta            timestamptz NOT NULL,
  return_available_at     timestamptz,
  operational_margin_min  integer NOT NULL DEFAULT 120 CHECK (operational_margin_min >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_backhaul_has_parent CHECK (trip_type = 'ONE_WAY' OR parent_trip_id IS NOT NULL),
  CONSTRAINT chk_no_self_parent CHECK (parent_trip_id IS NULL OR parent_trip_id <> id),
  -- El BACKHAUL nace con start_at == eta == return_available_at (slot disponible).
  CONSTRAINT chk_eta_order CHECK (original_eta >= start_at AND adjusted_eta >= start_at)
);

CREATE INDEX IF NOT EXISTS idx_trips_corridor ON trips USING GIST (route_corridor);
CREATE INDEX IF NOT EXISTS idx_trips_origin ON trips USING GIST (origin_point);
CREATE INDEX IF NOT EXISTS idx_trips_destination ON trips USING GIST (destination_point);
CREATE INDEX IF NOT EXISTS idx_trips_company ON trips (carrier_company_id, start_at DESC);
CREATE INDEX IF NOT EXISTS idx_trips_in_transit ON trips (id) WHERE status = 'IN_TRANSIT';
CREATE INDEX IF NOT EXISTS idx_trips_backhaul_open ON trips (return_available_at, adjusted_eta)
  WHERE trip_type = 'BACKHAUL' AND status = 'AVAILABLE_IDLE';
-- IDEMPOTENCIA del worker: un solo BACKHAUL por viaje de ida.
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_backhaul_per_parent
  ON trips (parent_trip_id) WHERE trip_type = 'BACKHAUL' AND parent_trip_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_trips_updated ON trips;
CREATE TRIGGER trg_trips_updated BEFORE UPDATE ON trips
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TABLE IF NOT EXISTS trip_assignments (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id              uuid NOT NULL REFERENCES trips(id),
  company_id           text COLLATE "C" NOT NULL REFERENCES carrier_companies(rif),
  vehicle_id           text COLLATE "C" NOT NULL REFERENCES vehicles(plate),
  trailer_id           text COLLATE "C" REFERENCES trailers(plate),
  driver_id            uuid NOT NULL REFERENCES carrier_company_members(id),
  assigned_by_user_id  text COLLATE "C" NOT NULL REFERENCES users(cedula),
  assignment_reason    text NOT NULL CHECK (assignment_reason IN (
    'INITIAL_DISPATCH','DEFAULT_DRIVER_AUTO','FLEET_SWAP_MECHANICAL','DRIVER_SHIFT_ROTATION')),
  is_active            boolean NOT NULL DEFAULT true,
  assigned_at          timestamptz NOT NULL DEFAULT now(),
  unassigned_at        timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_unassign_order CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at),
  CONSTRAINT chk_inactive_closed CHECK (is_active OR unassigned_at IS NOT NULL)
);

-- Índice EXACTO exigido por el spec.
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_assignment_per_trip
  ON trip_assignments (trip_id) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_assignments_active_driver
  ON trip_assignments (driver_id, assigned_at) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_assignments_active_vehicle
  ON trip_assignments (vehicle_id, assigned_at) WHERE is_active;

-- Bitácora auditable: SÓLO se permite desactivar, nunca reescribir la asignación.
CREATE OR REPLACE FUNCTION fn_trip_assignment_close_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'trip_assignments es auditable: DELETE prohibido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.is_active = FALSE THEN
    RAISE EXCEPTION 'La asignación ya fue desactivada'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.is_active <> FALSE OR NEW.unassigned_at IS NULL THEN
    RAISE EXCEPTION 'Sólo se permite desactivar (is_active=false, unassigned_at)'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (to_jsonb(NEW) - 'is_active' - 'unassigned_at')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'is_active' - 'unassigned_at') THEN
    RAISE EXCEPTION 'El resto de la asignación es inmutable'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_trip_assignments_close_only ON trip_assignments;
CREATE TRIGGER trg_trip_assignments_close_only BEFORE UPDATE OR DELETE ON trip_assignments
  FOR EACH ROW EXECUTE FUNCTION fn_trip_assignment_close_only();
