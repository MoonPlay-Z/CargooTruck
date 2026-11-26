-- Se ejecuta UNA sola vez al crear el volumen de datos.
-- El resto del esquema lo aplica `npm run migration:run` (idempotente, versionado).
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS citext;

-- Roles de menor privilegio (el contenedor corre como superusuario aquí).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'srv_rw') THEN
    CREATE ROLE srv_rw NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'srv_ro') THEN
    CREATE ROLE srv_ro NOLOGIN;
  END IF;
END
$$;
