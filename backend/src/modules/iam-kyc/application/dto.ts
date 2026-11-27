import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  CompanyRole,
  DocumentType,
  LicenseGrade,
  normalizeBusinessKey,
  TrailerBodyType,
  VehicleBodyType,
} from '@shared/domain';

const DECIMAL_RE = /^\d+(?:\.\d{1,2})?$/;

/** Normaliza en el DTO antes de que el VO de dominio valide (defensa en profundidad). */
function CanonicalKey(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeBusinessKey(value) : value,
  );
}

const CEDULA_RE = /^[VE][0-9]{6,9}$/;
const RIF_RE = /^[VEJGPC][0-9]{9}$/;
const PLATE_RE = /^[A-Z0-9]{5,10}$/;

export class LoginDto {
  @IsString()
  @MinLength(1)
  identifier!: string;

  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @CanonicalKey()
  @IsString()
  @Matches(RIF_RE)
  companyRif?: string;
}

export class VehicleDraftDto {
  @CanonicalKey()
  @IsString()
  @Matches(PLATE_RE)
  plate!: string;

  @IsString()
  @IsIn(Object.values(VehicleBodyType))
  bodyType!: VehicleBodyType;

  @IsString()
  @Matches(DECIMAL_RE)
  maxWeightKg!: string;

  @IsString()
  @Matches(DECIMAL_RE)
  maxVolumeM3!: string;

  @IsString()
  @IsIn(Object.values(LicenseGrade))
  requiredLicenseGrade!: LicenseGrade;

  @IsOptional()
  @IsBoolean()
  isTractor?: boolean;
}

/** Registro de camionero freelancer: SÓLO cédula (el RIF se deriva). */
export class RegisterFreelanceCarrierDto {
  @CanonicalKey()
  @IsString()
  @Matches(CEDULA_RE)
  cedula!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(10)
  password!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  /** Opcional: se autocompleta desde la API cuando se envía `lookupId`. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  legalName?: string;

  /** `lookupId` opaco de un solo uso devuelto por `POST /identity/lookup`. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  lookupId?: string;

  @IsString()
  @IsIn(Object.values(LicenseGrade))
  licenseGrade!: LicenseGrade;

  @IsOptional()
  @ValidateNested()
  @Type(() => VehicleDraftDto)
  vehicle?: VehicleDraftDto;
}

export class RegisterTransportCompanyDto {
  @CanonicalKey()
  @IsString()
  @Matches(RIF_RE)
  rif!: string;

  /** Opcional: se autocompleta desde SENIAT si se envía `rifLookupId`. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  legalName?: string;

  /** `lookupId` opaco de un solo uso devuelto por POST /rif-registry/lookup. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  rifLookupId?: string;

  @CanonicalKey()
  @IsString()
  @Matches(CEDULA_RE)
  ownerCedula!: string;

  @IsEmail()
  ownerEmail!: string;

  @IsString()
  @MinLength(10)
  ownerPassword!: string;

  @IsOptional()
  @IsString()
  ownerPhone?: string;
}

export class RegisterShipperDto {
  @CanonicalKey()
  @IsString()
  @Matches(RIF_RE)
  rif!: string;

  @IsString()
  @MinLength(2)
  legalName!: string;

  @CanonicalKey()
  @IsString()
  @Matches(CEDULA_RE)
  ownerCedula!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(10)
  password!: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

export class VerifyCompanyRifDto {
  @CanonicalKey()
  @IsString()
  @Matches(RIF_RE)
  rif!: string;
}

export class AddFleetMemberDto {
  @CanonicalKey()
  @IsString()
  @Matches(CEDULA_RE)
  cedula!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(10)
  password!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @IsIn(Object.values(CompanyRole))
  companyRole!: CompanyRole;

  @IsOptional()
  @IsString()
  @IsIn(Object.values(LicenseGrade))
  licenseGrade?: LicenseGrade;

  /** Opcional: autocompleta `users.full_name` sin llamadas de red en la transacción. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  lookupId?: string;
}

export class TrailerDraftDto {
  @CanonicalKey()
  @IsString()
  @Matches(PLATE_RE)
  plate!: string;

  @IsString()
  @IsIn(Object.values(TrailerBodyType))
  bodyType!: TrailerBodyType;

  @IsString()
  @Matches(DECIMAL_RE)
  maxWeightKg!: string;
}

export class RegisterVehicleDto {
  @CanonicalKey()
  @IsString()
  @Matches(PLATE_RE)
  plate!: string;

  @IsString()
  @IsIn(Object.values(VehicleBodyType))
  bodyType!: VehicleBodyType;

  @IsString()
  @Matches(DECIMAL_RE)
  maxWeightKg!: string;

  @IsString()
  @Matches(DECIMAL_RE)
  maxVolumeM3!: string;

  @IsString()
  @IsIn(Object.values(LicenseGrade))
  requiredLicenseGrade!: LicenseGrade;

  @IsOptional()
  @IsString()
  defaultDriverId?: string;

  @IsOptional()
  @IsBoolean()
  isTractor?: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => TrailerDraftDto)
  trailer?: TrailerDraftDto;
}

export const KycEntityType = {
  CARRIER_COMPANY: 'CARRIER_COMPANY',
  SHIPPER_PROFILE: 'SHIPPER_PROFILE',
  MEMBER: 'MEMBER',
  VEHICLE: 'VEHICLE',
  TRAILER: 'TRAILER',
} as const;
export type KycEntityType = (typeof KycEntityType)[keyof typeof KycEntityType];

export class UpdateReturnPreferencesDto {
  @IsBoolean()
  acceptsExtendedDetours!: boolean;

  @IsString()
  @Matches(DECIMAL_RE)
  maxDetourKm!: string;
}

export class ApproveEntityKycDto {
  @IsString()
  @IsIn(Object.values(KycEntityType))
  entityType!: KycEntityType;

  @IsString()
  @MinLength(1)
  entityId!: string;
}

/** Catálogo de documentos obligatorios por tipo de entidad (espejo de SQL). */
export const MANDATORY_DOCUMENTS: Readonly<Record<KycEntityType, readonly DocumentType[]>> = {
  CARRIER_COMPANY: ['RIF', 'CARGO_POLICY'],
  SHIPPER_PROFILE: ['RIF'],
  MEMBER: ['DRIVER_LICENSE', 'MEDICAL_CERT'],
  VEHICLE: ['RCV', 'VEHICLE_TITLE'],
  TRAILER: ['TRAILER_TITLE'],
};

/** Utilidad usada en tests para no repetir literales. */
export const DOCUMENT_TYPE_VALUES: readonly DocumentType[] = Object.values(DocumentType);

/* ── KYC documental: carga, revisión y consulta ─────────────────────────────── */

export const KycDocumentDecision = {
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type KycDocumentDecision = (typeof KycDocumentDecision)[keyof typeof KycDocumentDecision];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTENT_TYPE_RE = /^[a-zA-Z0-9!#$&^_+.=-]+\/[a-zA-Z0-9!#$&^_+.=-]+$/;

/**
 * Registra un documento y devuelve la URL prefirmada para subir el binario.
 * `entityId` NO se normaliza con `CanonicalKey()`: según `entityType` es un RIF,
 * una placa o un UUID (los guiones del UUID son significativos).
 */
export class RegisterComplianceDocumentDto {
  @IsString()
  @IsIn(Object.values(KycEntityType))
  entityType!: KycEntityType;

  @IsString()
  @MinLength(1)
  entityId!: string;

  @IsString()
  @IsIn(Object.values(DocumentType))
  documentType!: DocumentType;

  @IsString()
  @Matches(CONTENT_TYPE_RE)
  contentType!: string;

  @IsOptional()
  @Matches(DATE_RE)
  issuedAt?: string;

  @IsOptional()
  @Matches(DATE_RE)
  expiresAt?: string;
}

/** Revisión de un documento por un ADMIN. */
export class ReviewComplianceDocumentDto {
  @IsString()
  @Matches(UUID_RE)
  documentId!: string;

  @IsString()
  @IsIn(Object.values(KycDocumentDecision))
  decision!: KycDocumentDecision;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}

/** Consulta del estado documental de UNA entidad (aislamiento multi-tenant). */
export class ListComplianceDocumentsDto {
  @IsString()
  @IsIn(Object.values(KycEntityType))
  entityType!: KycEntityType;

  @IsString()
  @MinLength(1)
  entityId!: string;
}

/* ── Acceso con OpenStreetMap ─────────────────────────────────────────────── */

/** `code` y `state` llegan del redirect de OSM: se acotan por longitud. */
export class OsmExchangeDto {
  @IsString()
  @MinLength(8)
  @MaxLength(512)
  code!: string;

  @IsString()
  @MinLength(16)
  @MaxLength(128)
  state!: string;
}

export class OsmSessionDto {
  @IsString()
  @MinLength(16)
  @MaxLength(128)
  ticket!: string;

  /** Obligatorio sólo si la cédula pertenece a varias empresas. */
  @IsOptional()
  @CanonicalKey()
  @IsString()
  @Matches(RIF_RE)
  companyRif?: string;
}

export class OsmLinkDto {
  @IsString()
  @MinLength(16)
  @MaxLength(128)
  linkToken!: string;
}
