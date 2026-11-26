import { Module } from '@nestjs/common';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  COMPLIANCE_DOCUMENT_REPOSITORY,
  ACCESS_TOKEN_SIGNER,
  LEGAL_SUBJECT_REPOSITORY,
  SHIPPER_PROFILE_REPOSITORY,
  TRAILER_REPOSITORY,
  USER_REPOSITORY,
  VEHICLE_REPOSITORY,
  VERIFICATION_QUERY,
} from '../application/tokens';
import {
  CarrierCompanyMemberRepository,
  CarrierCompanyRepository,
  ComplianceDocumentRepository,
  LegalSubjectRepository,
  ShipperProfileRepository,
  SqlGateway,
  TrailerRepository,
  UserRepository,
  VehicleRepository,
  VerificationQuery,
} from './persistence/repositories';
import { JwtAccessTokenSigner } from './jwt-access-token-signer';

const bindings = [
  { provide: LEGAL_SUBJECT_REPOSITORY, useExisting: LegalSubjectRepository },
  { provide: USER_REPOSITORY, useExisting: UserRepository },
  { provide: CARRIER_COMPANY_REPOSITORY, useExisting: CarrierCompanyRepository },
  { provide: CARRIER_COMPANY_MEMBER_REPOSITORY, useExisting: CarrierCompanyMemberRepository },
  { provide: SHIPPER_PROFILE_REPOSITORY, useExisting: ShipperProfileRepository },
  { provide: VEHICLE_REPOSITORY, useExisting: VehicleRepository },
  { provide: TRAILER_REPOSITORY, useExisting: TrailerRepository },
  { provide: COMPLIANCE_DOCUMENT_REPOSITORY, useExisting: ComplianceDocumentRepository },
  { provide: VERIFICATION_QUERY, useExisting: VerificationQuery },
  { provide: ACCESS_TOKEN_SIGNER, useExisting: JwtAccessTokenSigner },
];

/** Adaptadores: repositorios SQL nativo + consulta de verificación. */
@Module({
  providers: [
    SqlGateway,
    LegalSubjectRepository,
    UserRepository,
    CarrierCompanyRepository,
    CarrierCompanyMemberRepository,
    ShipperProfileRepository,
    VehicleRepository,
    TrailerRepository,
    ComplianceDocumentRepository,
    VerificationQuery,
    JwtAccessTokenSigner,
    ...bindings,
  ],
  exports: bindings.map((b) => b.provide),
})
export class IamKycInfrastructureModule {}
