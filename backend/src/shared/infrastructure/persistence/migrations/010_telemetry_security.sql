-- 010 · Telemetría en tiempo real, seguridad y anomalías (Fase 5)

-- Histórico de ALTO VOLUMEN: particionado mensual por recorded_at.
-- Sin FKs a propósito (ingesta rápida); la validación de driverId se hace en el Gateway.
CREATE TABLE IF NOT EXISTS vehicle_telemetry_logs (
  id                  uuid NOT NULL DEFAULT gen_random_uuid(),
  vehicle_plate       text COLLATE "C" NOT NULL,
  trip_id             uuid,
  driver_id           uuid,
  location            geography(Point, 4326) NOT NULL,
  speed_kmh           numeric(6,2) NOT NULL CHECK (speed_kmh >= 0),
  heading             smallint CHECK (heading BETWEEN 0 AND 360),
  battery_pct         smallint CHECK (battery_pct BETWEEN 0 AND 100),
  device_timestamp    timestamptz NOT NULL,
  recorded_at         timestamptz NOT NULL DEFAULT now(),
  is_hidden           boolean NOT NULL DEFAULT false,  -- modo silencioso (Nivel 3)
  sampling_interval_s smallint NOT NULL DEFAULT 30,   -- 30 -> 3 en Nivel 1
  PRIMARY KEY (id, recorded_at)
) PARTITION BY RANGE (recorded_at);

CREATE TABLE IF NOT EXISTS vehicle_telemetry_logs_2026_11
  PARTITION OF vehicle_telemetry_logs
  FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE IF NOT EXISTS vehicle_telemetry_logs_2026_12
  PARTITION OF vehicle_telemetry_logs
  FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
CREATE TABLE IF NOT EXISTS vehicle_telemetry_logs_default
  PARTITION OF vehicle_telemetry_logs DEFAULT;

CREATE INDEX IF NOT EXISTS idx_telemetry_vehicle_time
  ON vehicle_telemetry_logs (vehicle_plate, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_trip_time
  ON vehicle_telemetry_logs (trip_id, recorded_at DESC) WHERE trip_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_telemetry_recorded_brin
  ON vehicle_telemetry_logs USING BRIN (recorded_at) WITH (pages_per_range = 32);

-- Geocercas seguras (plantas, estaciones, peajes, áreas de descanso).
CREATE TABLE IF NOT EXISTS safe_geofences (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind             text NOT NULL CHECK (kind IN ('SHIPPER_PLANT','GAS_STATION','TOLL','REST_AREA')),
  name             text NOT NULL,
  shipper_plant_id uuid REFERENCES shipper_plants(id),
  center           geography(Point, 4326) NOT NULL,
  radius_m         integer NOT NULL DEFAULT 300 CHECK (radius_m > 0),
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_safe_geofences_center ON safe_geofences USING GIST (center);

-- Zonas de riesgo (Nivel 1: tramo marcado) y bloqueos de corredor (Nivel 4).
CREATE TABLE IF NOT EXISTS corridor_risk_zones (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id    uuid REFERENCES trips(id),
  center     geography(Point, 4326) NOT NULL,
  radius_m   integer NOT NULL DEFAULT 2000 CHECK (radius_m > 0),
  severity   smallint NOT NULL DEFAULT 1,
  reason     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_risk_zones_center ON corridor_risk_zones USING GIST (center);

CREATE TABLE IF NOT EXISTS corridor_blocks (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id    uuid REFERENCES trips(id),
  center     geography(Point, 4326) NOT NULL,
  radius_m   integer NOT NULL DEFAULT 2000 CHECK (radius_m > 0),
  reason     text NOT NULL,
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_corridor_blocks_center ON corridor_blocks USING GIST (center);
CREATE INDEX IF NOT EXISTS idx_corridor_blocks_active ON corridor_blocks (created_at DESC)
  WHERE is_active = TRUE;

-- Bitácora de anomalías detectadas automáticamente.
CREATE TABLE IF NOT EXISTS anomaly_events (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id                  uuid NOT NULL REFERENCES trips(id),
  vehicle_plate            text COLLATE "C" NOT NULL,
  anomaly_type             text NOT NULL CHECK (anomaly_type IN
    ('ROUTE_DEVIATION','UNJUSTIFIED_STOP','HEARTBEAT_LOST','AUTO_ANOMALY_DETECTED')),
  detected_at              timestamptz NOT NULL DEFAULT now(),
  location                 geography(Point, 4326),
  distance_from_corridor_m numeric(10,2),
  heartbeat_lag_s          integer,
  speed_kmh                numeric(6,2),
  metadata                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved_at              timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_anomaly_unresolved
  ON anomaly_events (detected_at) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_anomaly_trip
  ON anomaly_events (trip_id, detected_at DESC);
