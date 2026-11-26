CREATE TABLE public.market_shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipper_company text NOT NULL,
  origin_city text NOT NULL, origin_state text NOT NULL, origin_address text NOT NULL DEFAULT '',
  origin_lat double precision, origin_lng double precision,
  dest_city text NOT NULL, dest_state text NOT NULL, dest_address text NOT NULL DEFAULT '',
  dest_lat double precision, dest_lng double precision,
  cargo_type text NOT NULL, description text NOT NULL DEFAULT '',
  weight_kg numeric NOT NULL, volume_m3 numeric,
  trip_mode text NOT NULL DEFAULT 'ONE_WAY',
  share_space boolean NOT NULL DEFAULT false,
  price numeric NOT NULL,
  pickup_from timestamptz, pickup_to timestamptz,
  contact_name text NOT NULL DEFAULT '', contact_phone text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'OPEN',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.market_shipments TO service_role;
ALTER TABLE public.market_shipments ENABLE ROW LEVEL SECURITY;
CREATE INDEX market_shipments_state_idx ON public.market_shipments(origin_state, status);

CREATE TABLE public.market_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES public.market_shipments(id) ON DELETE CASCADE,
  carrier_company text NOT NULL,
  vehicle_plate text NOT NULL DEFAULT '',
  offer_price numeric,
  uses_return boolean NOT NULL DEFAULT false,
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.market_applications TO service_role;
ALTER TABLE public.market_applications ENABLE ROW LEVEL SECURITY;
CREATE INDEX market_applications_shipment_idx ON public.market_applications(shipment_id);