-- 005 · Triggers e índices de iam-kyc

-- Normalización de claves naturales (BEFORE: los CHECK de tabla se evalúan después).
DROP TRIGGER IF EXISTS trg_users_norm ON users;
CREATE TRIGGER trg_users_norm BEFORE INSERT OR UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION fn_normalize_business_key();
DROP TRIGGER IF EXISTS trg_subjects_norm ON legal_subjects;
CREATE TRIGGER trg_subjects_norm BEFORE INSERT OR UPDATE ON legal_subjects
  FOR EACH ROW EXECUTE FUNCTION fn_normalize_business_key();
DROP TRIGGER IF EXISTS trg_companies_norm ON carrier_companies;
CREATE TRIGGER trg_companies_norm BEFORE INSERT OR UPDATE ON carrier_companies
  FOR EACH ROW EXECUTE FUNCTION fn_normalize_business_key();
DROP TRIGGER IF EXISTS trg_shippers_norm ON shipper_profiles;
CREATE TRIGGER trg_shippers_norm BEFORE INSERT OR UPDATE ON shipper_profiles
  FOR EACH ROW EXECUTE FUNCTION fn_normalize_business_key();
DROP TRIGGER IF EXISTS trg_vehicles_norm ON vehicles;
CREATE TRIGGER trg_vehicles_norm BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION fn_normalize_business_key();
DROP TRIGGER IF EXISTS trg_trailers_norm ON trailers;
CREATE TRIGGER trg_trailers_norm BEFORE INSERT OR UPDATE ON trailers
  FOR EACH ROW EXECUTE FUNCTION fn_normalize_business_key();

-- Inmutabilidad de las PRIMARY KEY de negocio.
DROP TRIGGER IF EXISTS trg_users_pk ON users;
CREATE TRIGGER trg_users_pk BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION fn_reject_pk_change('cedula');
DROP TRIGGER IF EXISTS trg_subjects_pk ON legal_subjects;
CREATE TRIGGER trg_subjects_pk BEFORE UPDATE ON legal_subjects
  FOR EACH ROW EXECUTE FUNCTION fn_reject_pk_change('rif');
DROP TRIGGER IF EXISTS trg_companies_pk ON carrier_companies;
CREATE TRIGGER trg_companies_pk BEFORE UPDATE ON carrier_companies
  FOR EACH ROW EXECUTE FUNCTION fn_reject_pk_change('rif');
DROP TRIGGER IF EXISTS trg_shippers_pk ON shipper_profiles;
CREATE TRIGGER trg_shippers_pk BEFORE UPDATE ON shipper_profiles
  FOR EACH ROW EXECUTE FUNCTION fn_reject_pk_change('rif');
DROP TRIGGER IF EXISTS trg_vehicles_pk ON vehicles;
CREATE TRIGGER trg_vehicles_pk BEFORE UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION fn_reject_pk_change('plate');
DROP TRIGGER IF EXISTS trg_trailers_pk ON trailers;
CREATE TRIGGER trg_trailers_pk BEFORE UPDATE ON trailers
  FOR EACH ROW EXECUTE FUNCTION fn_reject_pk_change('plate');

-- updated_at + version (sólo tablas que tienen ambas columnas).
DROP TRIGGER IF EXISTS trg_users_updated ON users;
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
DROP TRIGGER IF EXISTS trg_subjects_updated ON legal_subjects;
CREATE TRIGGER trg_subjects_updated BEFORE UPDATE ON legal_subjects
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
DROP TRIGGER IF EXISTS trg_companies_updated ON carrier_companies;
CREATE TRIGGER trg_companies_updated BEFORE UPDATE ON carrier_companies
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
DROP TRIGGER IF EXISTS trg_members_updated ON carrier_company_members;
CREATE TRIGGER trg_members_updated BEFORE UPDATE ON carrier_company_members
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
DROP TRIGGER IF EXISTS trg_shippers_updated ON shipper_profiles;
CREATE TRIGGER trg_shippers_updated BEFORE UPDATE ON shipper_profiles
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
DROP TRIGGER IF EXISTS trg_plants_updated ON shipper_plants;
CREATE TRIGGER trg_plants_updated BEFORE UPDATE ON shipper_plants
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
DROP TRIGGER IF EXISTS trg_vehicles_updated ON vehicles;
CREATE TRIGGER trg_vehicles_updated BEFORE UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
DROP TRIGGER IF EXISTS trg_trailers_updated ON trailers;
CREATE TRIGGER trg_trailers_updated BEFORE UPDATE ON trailers
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

-- Regla: freelancer ⇒ sujeto NATURAL con cédula.
DROP TRIGGER IF EXISTS trg_freelance_natural ON carrier_companies;
CREATE CONSTRAINT TRIGGER trg_freelance_natural
  AFTER INSERT OR UPDATE ON carrier_companies
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION fn_assert_freelance_natural();

-- ── Índices ────────────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS idx_legal_subjects_cedula
  ON legal_subjects (cedula) WHERE cedula IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_owner_per_company
  ON carrier_company_members (company_id) WHERE company_role = 'COMPANY_OWNER';
CREATE INDEX IF NOT EXISTS idx_members_company
  ON carrier_company_members (company_id, company_role) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_members_user
  ON carrier_company_members (user_id) WHERE is_active;

CREATE INDEX IF NOT EXISTS idx_shipper_plants_location
  ON shipper_plants USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_vehicles_location
  ON vehicles USING GIST (current_location);
CREATE INDEX IF NOT EXISTS idx_vehicles_heartbeat
  ON vehicles (last_heartbeat_at) WHERE last_heartbeat_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_eligible
  ON vehicles (company_id)
  WHERE verification_status = 'VERIFIED' AND operational_status = 'AVAILABLE_IDLE';
CREATE INDEX IF NOT EXISTS idx_trailers_location
  ON trailers USING GIST (current_location);

CREATE INDEX IF NOT EXISTS idx_docs_subject
  ON compliance_documents (company_id, member_id, vehicle_id, trailer_id);
CREATE INDEX IF NOT EXISTS idx_docs_expiring
  ON compliance_documents (expires_at)
  WHERE audit_status = 'APPROVED' AND expires_at IS NOT NULL;

-- ── Menor privilegio y RLS (defensa en profundidad, DESACTIVADO por defecto) ───
-- La autoridad es la validación explícita de tenant en cada caso de uso (D5/D7).
-- Activar RLS sin `SET LOCAL app.current_company_id` en TODAS las lecturas haría
-- invisibles las filas. Habilitar sólo tras auditar cada repositorio:
--
-- ALTER TABLE carrier_company_members ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE carrier_company_members FORCE ROW LEVEL SECURITY;
-- CREATE POLICY tenant_isolation ON carrier_company_members
--   USING      (company_id = fn_current_company_id())
--   WITH CHECK (company_id = fn_current_company_id());
-- GRANT SELECT, INSERT ON carrier_company_members TO srv_rw;
-- GRANT UPDATE (is_active, verification_status, verified_at, driver_status)
--   ON carrier_company_members TO srv_rw;
-- REVOKE UPDATE, DELETE ON compliance_documents FROM srv_rw;
