-- 020 · Configuración de rastreo por usuario

CREATE TABLE IF NOT EXISTS user_tracking_settings (
  user_cedula             text COLLATE "C" PRIMARY KEY REFERENCES users(cedula) ON DELETE CASCADE,
  tracking_enabled        boolean NOT NULL DEFAULT true,
  share_live_location     boolean NOT NULL DEFAULT true,
  show_affiliation        boolean NOT NULL DEFAULT true,
  show_truck_availability boolean NOT NULL DEFAULT true,
  refresh_interval_sec    integer NOT NULL DEFAULT 15 CHECK (refresh_interval_sec BETWEEN 5 AND 300),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
