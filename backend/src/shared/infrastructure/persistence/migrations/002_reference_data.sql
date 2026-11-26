-- 002 · Catálogos (idempotente)

CREATE TABLE IF NOT EXISTS license_grades (
  code  text PRIMARY KEY,
  rank  smallint NOT NULL UNIQUE CHECK (rank BETWEEN 1 AND 4),
  label text NOT NULL
);
INSERT INTO license_grades (code, rank, label) VALUES
  ('3ER_GRADO', 1, '3er Grado'),
  ('4TO_GRADO', 2, '4to Grado'),
  ('5TO_GRADO', 3, '5to Grado'),
  ('TITULO_SUPERIOR', 4, 'Título Superior')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS document_types (
  code         text PRIMARY KEY,
  applies_to   text NOT NULL CHECK (applies_to IN ('COMPANY','MEMBER','VEHICLE','TRAILER')),
  is_mandatory boolean NOT NULL DEFAULT true,
  has_expiry   boolean NOT NULL DEFAULT true
);
INSERT INTO document_types (code, applies_to, is_mandatory, has_expiry) VALUES
  ('RIF',              'COMPANY', true, false),
  ('DRIVER_LICENSE',   'MEMBER',  true, true),
  ('MEDICAL_CERT',     'MEMBER',  true, true),
  ('RCV',              'VEHICLE', true, true),
  ('CARGO_POLICY',     'COMPANY', true, true),
  ('VEHICLE_TITLE',    'VEHICLE', true, false),
  ('TRAILER_TITLE',    'TRAILER', true, false)
ON CONFLICT (code) DO NOTHING;

-- Catálogo de auditoría: la AUTORIDAD de las reglas es la state machine en domain/.
CREATE TABLE IF NOT EXISTS stop_event_codes (
  code                  text PRIMARY KEY,
  category              text NOT NULL CHECK (category IN ('ROUTINE','INCIDENT','ACCIDENT','SECURITY')),
  default_eta_delta_min integer NOT NULL DEFAULT 0,
  target_state          text,
  severity              smallint NOT NULL DEFAULT 1
);
INSERT INTO stop_event_codes (code, category, default_eta_delta_min, target_state, severity) VALUES
  ('REFUELING',             'ROUTINE',   30, 'PAUSED_ROUTINE',  1),
  ('MEAL_BREAK',            'ROUTINE',   50, 'PAUSED_ROUTINE',  1),
  ('MANDATORY_REST',        'ROUTINE',  420, 'PAUSED_ROUTINE',  1),
  ('CHECKPOINT_INSPECTION', 'ROUTINE',   20, 'PAUSED_ROUTINE',  1),
  ('MINOR_MECHANICAL',      'INCIDENT',   0, 'PAUSED_INCIDENT', 2),
  ('ROAD_CLOSURE',          'INCIDENT',   0, 'PAUSED_INCIDENT', 2),
  ('ACCIDENT_G1_MINOR',     'ACCIDENT',  90, 'PAUSED_INCIDENT', 2),
  ('ACCIDENT_G2_MODERATE',  'ACCIDENT',   0, 'OUT_OF_SERVICE',  3),
  ('ACCIDENT_G3_CRITICAL',  'ACCIDENT',   0, 'OUT_OF_SERVICE',  4),
  ('SUSPICIOUS_ACTIVITY',   'SECURITY',   0, 'IN_TRANSIT',      1),
  ('ROBBERY_ATTEMPT',       'SECURITY',   0, 'PAUSED_INCIDENT', 2),
  ('ROBBERY_IN_PROGRESS',   'SECURITY',   0, 'SECURITY_ALERT',  3),
  ('ATTACK_CRITICAL',       'SECURITY',   0, 'SECURITY_ALERT',  4),
  ('AUTO_ANOMALY_DETECTED', 'INCIDENT',   0, 'IN_TRANSIT',      2)
ON CONFLICT (code) DO NOTHING;
