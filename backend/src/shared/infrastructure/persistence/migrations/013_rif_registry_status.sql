-- 013 · Estado registral del contribuyente (hallazgo del foro: REGISTRO VENCIDO)
-- Migración NUEVA: 012_rif_registry.sql ya estaba aplicada y su checksum no se edita.

ALTER TABLE rif_registry_lookups
  ADD COLUMN IF NOT EXISTS siglas text;

ALTER TABLE rif_registry_lookups
  ADD COLUMN IF NOT EXISTS registro text
    CHECK (registro IN ('ACTIVO','VENCIDO','NO_APLICA'));

ALTER TABLE rif_registry_lookups
  ADD COLUMN IF NOT EXISTS captcha_id text;

CREATE INDEX IF NOT EXISTS idx_rif_registry_captcha
  ON rif_registry_lookups (captcha_id) WHERE captcha_id IS NOT NULL;
