-- 011 · El KYC del emisor comparte el flujo documental de las otras entidades.
ALTER TABLE compliance_documents
  ADD COLUMN IF NOT EXISTS shipper_id text COLLATE "C"
    REFERENCES shipper_profiles(rif) ON DELETE RESTRICT;

ALTER TABLE compliance_documents
  DROP CONSTRAINT IF EXISTS chk_exactly_one_subject;

ALTER TABLE compliance_documents
  ADD CONSTRAINT chk_exactly_one_subject
    CHECK (num_nonnulls(company_id, member_id, vehicle_id, trailer_id, shipper_id) = 1);
