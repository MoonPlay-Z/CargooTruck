CREATE TABLE public.vehicle_positions (
  device_id text PRIMARY KEY,
  plate text NOT NULL DEFAULT '',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  speed double precision NOT NULL DEFAULT 0,
  heading double precision,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.vehicle_positions TO service_role;
ALTER TABLE public.vehicle_positions ENABLE ROW LEVEL SECURITY;
CREATE INDEX vehicle_positions_updated_idx ON public.vehicle_positions(updated_at DESC);