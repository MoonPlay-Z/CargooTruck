-- 014_osm_identity.sql
-- Acceso con OpenStreetMap (OAuth 2.0, authorization code + state).
-- La identidad REAL sigue siendo `users.cedula`: OSM sólo es un método de acceso.

CREATE TABLE IF NOT EXISTS osm_identities (
  osm_user_id      bigint      PRIMARY KEY,
  osm_display_name text        NOT NULL,
  user_cedula      text COLLATE "C" NOT NULL UNIQUE REFERENCES users(cedula) ON DELETE CASCADE,
  linked_at        timestamptz NOT NULL DEFAULT now(),
  last_login_at    timestamptz,
  CONSTRAINT chk_osm_user_id_positive CHECK (osm_user_id > 0)
);

COMMENT ON TABLE osm_identities IS
  'Vincula una cuenta de OpenStreetMap con un usuario (cédula) de CargooTruck.';

-- Estado OAuth de un solo uso. Se guarda SHA-256: nunca el valor en claro.
CREATE TABLE IF NOT EXISTS osm_login_states (
  state_hash text        PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_osm_login_states_expires ON osm_login_states (expires_at);

-- Token para vincular OSM a una cuenta autenticada después del registro/login.
CREATE TABLE IF NOT EXISTS osm_link_tokens (
  token_hash       text        PRIMARY KEY,
  osm_user_id      bigint      NOT NULL,
  osm_display_name text        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  expires_at       timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_osm_link_tokens_expires ON osm_link_tokens (expires_at);

-- Ticket de sesión de un solo uso emitido al canjear el `code` (vida muy corta).
CREATE TABLE IF NOT EXISTS osm_login_tickets (
  ticket_hash text        PRIMARY KEY,
  user_cedula text COLLATE "C" NOT NULL REFERENCES users(cedula) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_osm_login_tickets_expires ON osm_login_tickets (expires_at);
