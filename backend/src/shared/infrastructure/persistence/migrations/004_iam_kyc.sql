-- 004 · iam-kyc: identidad con claves naturales (cédula / RIF / placa)

-- Raíz de identidad: un RIF = un sujeto, que puede tener rol de transportista,
-- de industria (SHIPPER) o ambos. `legal_name` es autoritativo aquí.
CREATE TABLE IF NOT EXISTS legal_subjects (
  rif        text COLLATE "C" PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('NATURAL','JURIDICA')),
  cedula     text COLLATE "C",
  legal_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_rif_canonical CHECK (
    rif = fn_normalize_tax_id(rif) AND rif ~ '^[VEJGPC][0-9]{9}$'),
  CONSTRAINT chk_cedula_canonical CHECK (
    cedula IS NULL OR (cedula = fn_normalize_tax_id(cedula) AND cedula ~ '^[VE][0-9]{6,9}$')),
  CONSTRAINT chk_natural_cedula  CHECK (kind <> 'NATURAL'  OR cedula IS NOT NULL),
  CONSTRAINT chk_natural_prefix  CHECK (kind <> 'NATURAL'  OR rif ~ '^[VE]'),
  CONSTRAINT chk_juridica_prefix CHECK (kind <> 'JURIDICA' OR rif ~ '^[JGPC]'),
  -- Derivación cédula → RIF sin el DV (posición 10 la valida el VO `Rif`):
  CONSTRAINT chk_natural_rif_from_cedula CHECK (
    kind <> 'NATURAL' OR (
      left(rif, 1) = left(cedula, 1)
      AND substring(rif from 2 for 8) = lpad(substring(cedula from 2), 8, '0')
      AND char_length(substring(cedula from 2)) <= 8
    ))
);

CREATE TABLE IF NOT EXISTS users (
  cedula            text COLLATE "C" PRIMARY KEY,
  email             citext NOT NULL UNIQUE,
  phone             text,
  password_hash     text NOT NULL,
  global_role       text NOT NULL CHECK (global_role IN ('SHIPPER','CARRIER_MEMBER','ADMIN')),
  is_active         boolean NOT NULL DEFAULT true,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_cedula_canonical CHECK (
    cedula = fn_normalize_tax_id(cedula) AND cedula ~ '^[VE][0-9]{6,9}$')
);

CREATE TABLE IF NOT EXISTS carrier_companies (
  rif                  text COLLATE "C" PRIMARY KEY REFERENCES legal_subjects(rif) ON DELETE RESTRICT,
  is_freelance_solo    boolean NOT NULL DEFAULT false,
  verification_status  text NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (verification_status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED')),
  verified_at          timestamptz,
  verified_by          text COLLATE "C" REFERENCES users(cedula),
  rejection_reason     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_rif_canonical CHECK (
    rif = fn_normalize_tax_id(rif) AND rif ~ '^[VEJGPC][0-9]{9}$')
);

CREATE TABLE IF NOT EXISTS carrier_company_members (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           text COLLATE "C" NOT NULL REFERENCES carrier_companies(rif) ON DELETE RESTRICT,
  user_id              text COLLATE "C" NOT NULL REFERENCES users(cedula) ON DELETE RESTRICT,
  company_role         text NOT NULL CHECK (company_role IN ('COMPANY_OWNER','FLEET_DISPATCHER','COMPANY_DRIVER')),
  license_grade        text REFERENCES license_grades(code),
  driver_status        text NOT NULL DEFAULT 'AVAILABLE'
    CHECK (driver_status IN ('AVAILABLE','ON_TRIP','MANDATORY_REST','OUT_OF_SERVICE','INACTIVE')),
  verification_status  text NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (verification_status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED')),
  verified_at          timestamptz,
  is_active            boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  UNIQUE (company_id, user_id, company_role),
  UNIQUE (id, company_id),
  CONSTRAINT chk_driver_has_grade CHECK (company_role <> 'COMPANY_DRIVER' OR license_grade IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS shipper_profiles (
  rif                  text COLLATE "C" PRIMARY KEY REFERENCES legal_subjects(rif) ON DELETE RESTRICT,
  user_cedula          text COLLATE "C" NOT NULL UNIQUE REFERENCES users(cedula),
  verification_status  text NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (verification_status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_rif_canonical CHECK (
    rif = fn_normalize_tax_id(rif) AND rif ~ '^[VEJGPC][0-9]{9}$')
);

CREATE TABLE IF NOT EXISTS shipper_plants (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipper_id  text COLLATE "C" NOT NULL REFERENCES shipper_profiles(rif) ON DELETE CASCADE,
  name        text NOT NULL,
  location    geography(Point, 4326) NOT NULL,
  address     text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  version     integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vehicles (
  plate                  text COLLATE "C" PRIMARY KEY,
  company_id             text COLLATE "C" NOT NULL REFERENCES carrier_companies(rif) ON DELETE RESTRICT,
  body_type              text NOT NULL
    CHECK (body_type IN ('CAVA','PLATAFORMA','GRANELERO','CHUTO','350','NPR','GANDOLA')),
  max_weight_kg          numeric(12,2) NOT NULL CHECK (max_weight_kg > 0),
  max_volume_m3          numeric(10,2) NOT NULL CHECK (max_volume_m3 > 0),
  required_license_grade text NOT NULL REFERENCES license_grades(code),
  default_driver_id      uuid,
  is_tractor             boolean NOT NULL DEFAULT false,
  verification_status    text NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (verification_status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED')),
  operational_status     text NOT NULL DEFAULT 'AVAILABLE_IDLE'
    CHECK (operational_status IN ('AVAILABLE_IDLE','ASSIGNED','IN_TRANSIT','OUT_OF_SERVICE','MAINTENANCE')),
  current_location       geography(Point, 4326),
  last_heartbeat_at      timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_plate_canonical CHECK (
    plate = fn_normalize_plate(plate) AND plate ~ '^[A-Z0-9]{5,10}$'),
  CONSTRAINT fk_default_driver_same_company
    FOREIGN KEY (default_driver_id, company_id)
    REFERENCES carrier_company_members (id, company_id)
);

CREATE TABLE IF NOT EXISTS trailers (
  plate               text COLLATE "C" PRIMARY KEY,
  company_id          text COLLATE "C" NOT NULL REFERENCES carrier_companies(rif) ON DELETE RESTRICT,
  body_type           text NOT NULL CHECK (body_type IN ('CAVA','PLATAFORMA','GRANELERO','GANDOLA')),
  max_weight_kg       numeric(12,2) NOT NULL CHECK (max_weight_kg > 0),
  max_volume_m3       numeric(10,2),
  verification_status text NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (verification_status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED')),
  operational_status  text NOT NULL DEFAULT 'AVAILABLE_IDLE'
    CHECK (operational_status IN ('AVAILABLE_IDLE','ASSIGNED','IN_TRANSIT','OUT_OF_SERVICE','MAINTENANCE')),
  current_location geography(Point, 4326),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer NOT NULL DEFAULT 0,
  CONSTRAINT chk_plate_canonical CHECK (
    plate = fn_normalize_plate(plate) AND plate ~ '^[A-Z0-9]{5,10}$')
);

-- Sujeto polimórfico: EXACTAMENTE un dueño. `num_nonnulls` está documentado
-- por PostgreSQL para usarse en CHECK constraints.
CREATE TABLE IF NOT EXISTS compliance_documents (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_type    text NOT NULL REFERENCES document_types(code),
  company_id       text COLLATE "C" REFERENCES carrier_companies(rif),
  member_id        uuid REFERENCES carrier_company_members(id),
  vehicle_id       text COLLATE "C" REFERENCES vehicles(plate),
  trailer_id       text COLLATE "C" REFERENCES trailers(plate),
  s3_bucket        text NOT NULL,
  s3_url           text NOT NULL,
  content_sha256   text,
  issued_at        date,
  expires_at       date,
  audit_status     text NOT NULL DEFAULT 'PENDING_REVIEW'
    CHECK (audit_status IN ('PENDING_REVIEW','APPROVED','REJECTED')),
  reviewed_by      text COLLATE "C" REFERENCES users(cedula),
  reviewed_at      timestamptz,
  rejection_reason text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_exactly_one_subject
    CHECK (num_nonnulls(company_id, member_id, vehicle_id, trailer_id) = 1),
  CONSTRAINT chk_expiry CHECK (expires_at IS NULL OR issued_at IS NULL OR expires_at > issued_at)
);

CREATE TABLE IF NOT EXISTS user_device_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      text COLLATE "C" NOT NULL REFERENCES users(cedula) ON DELETE CASCADE,
  fcm_token    text NOT NULL UNIQUE,
  platform     text NOT NULL CHECK (platform IN ('ANDROID','IOS','WEB')),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Regla del freelancer (un CHECK no admite subconsultas → CONSTRAINT TRIGGER deferrable).
CREATE OR REPLACE FUNCTION fn_assert_freelance_natural() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE subject legal_subjects%ROWTYPE;
BEGIN
  SELECT * INTO subject FROM legal_subjects WHERE rif = NEW.rif;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RIF sin legal_subjects: registro incompleto'
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF NEW.is_freelance_solo AND (subject.kind <> 'NATURAL' OR subject.cedula IS NULL) THEN
    RAISE EXCEPTION 'El freelancer exige sujeto NATURAL con cédula'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
