-- 012 · Registro oficial de RIF jurídico (SENIAT) — Fase 1b-bis
-- Nota: 011_shipper_compliance.sql es del usuario; esta va DESPUÉS.
-- Auditoría APPEND-ONLY de consultas a contribuyente.seniat.gob.ve.
-- La razón social es dato público; no se guarda PII sensible.

CREATE TABLE IF NOT EXISTS rif_registry_lookups (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rif                  text COLLATE "C" NOT NULL,
  outcome              text NOT NULL CHECK (outcome IN
    ('FOUND','NOT_FOUND','INVALID','CAPTCHA_REQUIRED','UNAVAILABLE','ERROR')),
  legal_name           text,
  actividad_economica  text,
  condicion            text,
  agente_retencion     text,
  provider             text NOT NULL DEFAULT 'SENIAT',
  request_id           uuid NOT NULL,
  ip_hash              text,
  created_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rif_registry_rif
  ON rif_registry_lookups (rif, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rif_registry_outcome
  ON rif_registry_lookups (outcome, created_at DESC);

DROP TRIGGER IF EXISTS trg_rif_registry_immutable ON rif_registry_lookups;
CREATE TRIGGER trg_rif_registry_immutable BEFORE UPDATE OR DELETE ON rif_registry_lookups
  FOR EACH ROW EXECUTE FUNCTION fn_deny_mutation();
