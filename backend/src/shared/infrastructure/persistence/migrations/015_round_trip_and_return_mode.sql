-- Modalidad de viaje en solicitudes (Solo Ida vs Viaje Redondo)
-- y fases/preferencias de retorno inteligente del chofer.

ALTER TABLE shipment_requests
  ADD COLUMN IF NOT EXISTS trip_modality text NOT NULL DEFAULT 'ONE_WAY'
    CHECK (trip_modality IN ('ONE_WAY', 'ROUND_TRIP'));

ALTER TABLE carrier_company_members
  ADD COLUMN IF NOT EXISTS operational_phase text NOT NULL DEFAULT 'BUSCANDO_CARGA'
    CHECK (operational_phase IN ('BUSCANDO_CARGA', 'EN_RUTA_IDA', 'DISPONIBLE_RETORNO', 'EN_RUTA_RETORNO')),
  ADD COLUMN IF NOT EXISTS accepts_extended_detours boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_detour_km numeric(6,2) NOT NULL DEFAULT 30.00
    CHECK (max_detour_km >= 0);

CREATE INDEX IF NOT EXISTS idx_members_return_phase
  ON carrier_company_members (operational_phase, accepts_extended_detours)
  WHERE is_active = true AND company_role = 'COMPANY_DRIVER';
