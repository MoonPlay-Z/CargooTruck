-- 021 · Oficina física opcional para empresas transportistas

ALTER TABLE carrier_companies
  ADD COLUMN IF NOT EXISTS office_address text,
  ADD COLUMN IF NOT EXISTS office_location geography(Point, 4326);
