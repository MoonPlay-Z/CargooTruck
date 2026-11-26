/** Tokens de inyección: `application/` sólo conoce interfaces. */
export const LEGAL_SUBJECT_REPOSITORY = Symbol('ILegalSubjectRepository');
export const USER_REPOSITORY = Symbol('IUserRepository');
export const CARRIER_COMPANY_REPOSITORY = Symbol('ICarrierCompanyRepository');
export const CARRIER_COMPANY_MEMBER_REPOSITORY = Symbol('ICarrierCompanyMemberRepository');
export const SHIPPER_PROFILE_REPOSITORY = Symbol('IShipperProfileRepository');
export const VEHICLE_REPOSITORY = Symbol('IVehicleRepository');
export const TRAILER_REPOSITORY = Symbol('ITrailerRepository');
export const COMPLIANCE_DOCUMENT_REPOSITORY = Symbol('IComplianceDocumentRepository');
export const VERIFICATION_QUERY = Symbol('IVerificationQuery');
export { ACCESS_TOKEN_SIGNER } from './ports/access-token-signer.interface';
