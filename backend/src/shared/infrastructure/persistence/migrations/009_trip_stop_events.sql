-- 009 · Bitácora inmutable de detenciones y cierres de vía (Fase 4)
-- Append-only: SÓLO se permite cerrar la pausa (ended_at, actual_duration_min).
-- No hay endpoints de edición/borrado. Los actores se guardan como SNAPSHOT
-- de texto (sin FK) para que una rectificación no reescriba el histórico.

CREATE TABLE IF NOT EXISTS trip_stop_events (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id                uuid NOT NULL REFERENCES trips(id),
  affected_backhaul_id   uuid REFERENCES trips(id),
  -- Snapshots (sin FK): el hecho histórico conserva la placa/RIF tal como era.
  vehicle_plate          text COLLATE "C" NOT NULL,
  driver_id              uuid,
  company_rif            text COLLATE "C",
  category               text NOT NULL CHECK (category IN ('ROUTINE','INCIDENT','ACCIDENT','SECURITY')),
  code                   text NOT NULL REFERENCES stop_event_codes(code),
  severity               smallint NOT NULL DEFAULT 1,
  started_at             timestamptz NOT NULL DEFAULT now(),
  ended_at               timestamptz,
  estimated_duration_min integer NOT NULL DEFAULT 0 CHECK (estimated_duration_min >= 0),
  actual_duration_min    integer,
  eta_delta_min          integer NOT NULL DEFAULT 0,
  adjusted_eta_before    timestamptz,
  adjusted_eta_after     timestamptz,
  location               geography(Point, 4326) NOT NULL,
  result_state           text NOT NULL CHECK (result_state IN (
    'AVAILABLE_IDLE','EN_ROUTE_TO_PICKUP','AT_PICKUP_LOADING','IN_TRANSIT',
    'PAUSED_ROUTINE','PAUSED_INCIDENT','AT_DELIVERY_UNLOADING','SECURITY_ALERT',
    'OUT_OF_SERVICE','DELIVERED','CANCELLED_BY_INCIDENT')),
  photo_s3_urls          text[] NOT NULL DEFAULT '{}',
  seal_photo_s3_urls     text[] NOT NULL DEFAULT '{}',
  silent_mode            boolean NOT NULL DEFAULT false,  -- Fase 5 (Nivel 3)
  metadata               jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_stop_ended CHECK (ended_at IS NULL OR ended_at >= started_at),
  CONSTRAINT chk_stop_actual CHECK (actual_duration_min IS NULL OR actual_duration_min >= 0)
);

CREATE INDEX IF NOT EXISTS idx_stop_events_trip ON trip_stop_events (trip_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_stop_events_active ON trip_stop_events (trip_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_stop_events_location ON trip_stop_events USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_stop_events_backhaul ON trip_stop_events (affected_backhaul_id)
  WHERE affected_backhaul_id IS NOT NULL;

CREATE OR REPLACE FUNCTION fn_stop_event_close_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'trip_stop_events es append-only: DELETE prohibido'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'La pausa ya fue cerrada'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.ended_at IS NULL OR NEW.ended_at < NEW.started_at OR NEW.actual_duration_min IS NULL THEN
    RAISE EXCEPTION 'Cierre inválido: se requieren ended_at y actual_duration_min'
      USING ERRCODE = 'check_violation';
  END IF;
  IF (to_jsonb(NEW) - 'ended_at' - 'actual_duration_min')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'ended_at' - 'actual_duration_min') THEN
    RAISE EXCEPTION 'Sólo se permite cerrar la pausa; el resto es inmutable'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_stop_events_close_only ON trip_stop_events;
CREATE TRIGGER trg_stop_events_close_only BEFORE UPDATE OR DELETE ON trip_stop_events
  FOR EACH ROW EXECUTE FUNCTION fn_stop_event_close_only();

-- Reportes de cierre de vía: >= 2 camiones en radio 2 km activan la alerta.
CREATE TABLE IF NOT EXISTS road_closure_reports (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id        uuid NOT NULL REFERENCES trips(id),
  vehicle_plate  text COLLATE "C" NOT NULL,
  reported_by    text COLLATE "C",   -- snapshot de cédula, sin FK (bitácora)
  location       geography(Point, 4326) NOT NULL,
  reported_at    timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_road_closure_location ON road_closure_reports USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_road_closure_recent ON road_closure_reports (reported_at DESC);

DROP TRIGGER IF EXISTS trg_road_closure_immutable ON road_closure_reports;
CREATE TRIGGER trg_road_closure_immutable BEFORE UPDATE OR DELETE ON road_closure_reports
  FOR EACH ROW EXECUTE FUNCTION fn_deny_mutation();
