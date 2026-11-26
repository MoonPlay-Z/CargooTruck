-- 006 · Verificación externa de identidad (api.cedula.com.ve)
-- La verificación externa ES INDEPENDIENTE del KYC: un FOUND del proveedor
-- nunca pone carrier_companies.verification_status = VERIFIED.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS full_name text,
  ADD COLUMN IF NOT EXISTS identity_source text NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS identity_verified_at timestamptz;

ALTER TABLE legal_subjects
  ADD COLUMN IF NOT EXISTS identity_source text NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS identity_verified_at timestamptz;

-- Se añaden como constraints con nombre para que el runner sea idempotente.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_identity_source') THEN
    ALTER TABLE users ADD CONSTRAINT chk_users_identity_source
      CHECK (identity_source IN
        ('MANUAL','EXTERNALLY_VERIFIED','PENDING','UNAVAILABLE','DISCREPANCY_REVIEW'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_subjects_identity_source') THEN
    ALTER TABLE legal_subjects ADD CONSTRAINT chk_subjects_identity_source
      CHECK (identity_source IN
        ('MANUAL','EXTERNALLY_VERIFIED','PENDING','UNAVAILABLE','DISCREPANCY_REVIEW'));
  END IF;
END
$$;

-- Auditoría APPEND-ONLY. No guarda nombres ni RIF en claro: sólo el resultado.
CREATE TABLE IF NOT EXISTS identity_lookups (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_key        text COLLATE "C" NOT NULL,
  outcome             text NOT NULL CHECK (outcome IN
    ('FOUND','NOT_FOUND','ERROR','RATE_LIMITED','MALFORMED','DEFERRED')),
  provider            text NOT NULL DEFAULT 'CEDULA_COM_VE',
  provider_has_rif    boolean,
  provider_has_names  boolean,
  request_id          uuid NOT NULL,
  ip_hash             text,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_identity_lookups_doc
  ON identity_lookups (document_key, created_at DESC);

DROP TRIGGER IF EXISTS trg_identity_lookups_immutable ON identity_lookups;
CREATE TRIGGER trg_identity_lookups_immutable BEFORE UPDATE OR DELETE ON identity_lookups
  FOR EACH ROW EXECUTE FUNCTION fn_deny_mutation();
