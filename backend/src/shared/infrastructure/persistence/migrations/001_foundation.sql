-- 001 · Fundación (idempotente)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE OR REPLACE FUNCTION fn_set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  NEW.version := OLD.version + 1;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION fn_deny_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% es append-only: operación % prohibida', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

-- Normalización: sin ella el UNIQUE de claves naturales NO protege contra
-- 'V-12.345.678', 'v12345678' y 'V12345678' siendo tres registros distintos.
CREATE OR REPLACE FUNCTION fn_normalize_tax_id(raw text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT upper(regexp_replace(raw, '[^A-Za-z0-9]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION fn_normalize_plate(raw text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT upper(regexp_replace(raw, '[^A-Za-z0-9]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION fn_normalize_business_key() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'users' THEN
      NEW.cedula := fn_normalize_tax_id(NEW.cedula);
    WHEN 'legal_subjects' THEN
      NEW.rif := fn_normalize_tax_id(NEW.rif);
      IF NEW.cedula IS NOT NULL THEN
        NEW.cedula := fn_normalize_tax_id(NEW.cedula);
      END IF;
    WHEN 'carrier_companies', 'shipper_profiles' THEN
      NEW.rif := fn_normalize_tax_id(NEW.rif);
    WHEN 'vehicles', 'trailers' THEN
      NEW.plate := fn_normalize_plate(NEW.plate);
    ELSE
      NULL;
  END CASE;
  RETURN NEW;
END $$;

-- Claves de negocio INMUTABLES. Las tablas de auditoría guardan snapshot de
-- texto (sin FK) para que una rectificación no reescriba la bitácora.
CREATE OR REPLACE FUNCTION fn_reject_pk_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE col text := TG_ARGV[0];
BEGIN
  IF (to_jsonb(NEW) ->> col) IS DISTINCT FROM (to_jsonb(OLD) ->> col) THEN
    RAISE EXCEPTION 'La clave de negocio %.% es inmutable', TG_TABLE_NAME, col
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION fn_current_company_id() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.current_company_id', true), '')::text;
$$;
