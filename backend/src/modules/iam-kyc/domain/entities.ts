import {
  AggregateRoot,
  Cedula,
  CompanyRole,
  DocumentAuditStatus,
  DocumentType,
  DriverStatus,
  EntityTimestamps,
  GlobalRole,
  IdentitySource,
  LegalSubjectKind,
  LicenseGrade,
  newTimestamps,
  Plate,
  Rif,
  TrailerBodyType,
  VerificationStatus,
  VehicleBodyType,
  VehicleOperationalStatus,
} from '@shared/domain';

/**
 * Entidades puras de `iam-kyc`.
 * Cada una expone un `Snapshot` (datos primitivos) para que infrastructure/
 * haga el mapeo SQL sin que domain/ conozca nombres de columnas.
 */

/* ── legal_subjects ─────────────────────────────────────────────────────────── */
export interface LegalSubjectSnapshot {
  readonly rif: string;
  readonly kind: LegalSubjectKind;
  readonly cedula: string | null;
  readonly legalName: string;
  readonly identitySource: IdentitySource;
  readonly identityVerifiedAt: Date | null;
}

export class LegalSubject extends AggregateRoot {
  constructor(
    public readonly rif: Rif,
    public readonly kind: LegalSubjectKind,
    public readonly cedula: Cedula | null,
    public readonly legalName: string,
    public readonly identitySource: IdentitySource = 'MANUAL',
    public readonly identityVerifiedAt: Date | null = null,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(rif.value, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public toSnapshot(): LegalSubjectSnapshot {
    return {
      rif: this.rif.value,
      kind: this.kind,
      cedula: this.cedula?.value ?? null,
      legalName: this.legalName,
      identitySource: this.identitySource,
      identityVerifiedAt: this.identityVerifiedAt,
    };
  }

  public static fromSnapshot(s: LegalSubjectSnapshot): LegalSubject {
    return new LegalSubject(
      Rif.create(s.rif),
      s.kind,
      s.cedula === null ? null : Cedula.create(s.cedula),
      s.legalName,
      s.identitySource,
      s.identityVerifiedAt,
    );
  }
}

/* ── users ──────────────────────────────────────────────────────────────────── */
export interface UserSnapshot {
  readonly cedula: string;
  readonly email: string;
  readonly phone: string | null;
  readonly passwordHash: string;
  readonly globalRole: GlobalRole;
  readonly isActive: boolean;
  readonly fullName: string | null;
  readonly identitySource: IdentitySource;
  readonly identityVerifiedAt: Date | null;
}

export class User extends AggregateRoot {
  constructor(
    public readonly cedula: Cedula,
    public readonly email: string,
    public readonly phone: string | null,
    public readonly passwordHash: string,
    public readonly globalRole: GlobalRole,
    public readonly isActive: boolean,
    public readonly fullName: string | null = null,
    public readonly identitySource: IdentitySource = 'MANUAL',
    public readonly identityVerifiedAt: Date | null = null,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(cedula.value, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public toSnapshot(): UserSnapshot {
    return {
      cedula: this.cedula.value,
      email: this.email,
      phone: this.phone,
      passwordHash: this.passwordHash,
      globalRole: this.globalRole,
      isActive: this.isActive,
      fullName: this.fullName,
      identitySource: this.identitySource,
      identityVerifiedAt: this.identityVerifiedAt,
    };
  }

  public static fromSnapshot(s: UserSnapshot): User {
    return new User(
      Cedula.create(s.cedula),
      s.email,
      s.phone,
      s.passwordHash,
      s.globalRole,
      s.isActive,
      s.fullName,
      s.identitySource,
      s.identityVerifiedAt,
    );
  }
}

/* ── carrier_companies ──────────────────────────────────────────────────────── */
export interface CarrierCompanySnapshot {
  readonly rif: string;
  readonly isFreelanceSolo: boolean;
  readonly verificationStatus: VerificationStatus;
  readonly verifiedAt: Date | null;
  readonly rejectionReason: string | null;
}

export class CarrierCompany extends AggregateRoot {
  constructor(
    public readonly rif: Rif,
    public readonly isFreelanceSolo: boolean,
    public readonly verificationStatus: VerificationStatus,
    public readonly verifiedAt: Date | null,
    public readonly rejectionReason: string | null,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(rif.value, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public get isVerified(): boolean {
    return this.verificationStatus === 'VERIFIED';
  }

  public toSnapshot(): CarrierCompanySnapshot {
    return {
      rif: this.rif.value,
      isFreelanceSolo: this.isFreelanceSolo,
      verificationStatus: this.verificationStatus,
      verifiedAt: this.verifiedAt,
      rejectionReason: this.rejectionReason,
    };
  }

  public static fromSnapshot(s: CarrierCompanySnapshot): CarrierCompany {
    return new CarrierCompany(
      Rif.create(s.rif),
      s.isFreelanceSolo,
      s.verificationStatus,
      s.verifiedAt,
      s.rejectionReason,
    );
  }
}

/* ── carrier_company_members ────────────────────────────────────────────────── */
export interface CarrierCompanyMemberSnapshot {
  readonly id: string;
  readonly companyRif: string;
  readonly userCedula: string;
  readonly companyRole: CompanyRole;
  readonly licenseGrade: LicenseGrade | null;
  readonly driverStatus: DriverStatus;
  readonly verificationStatus: VerificationStatus;
  readonly isActive: boolean;
}

export class CarrierCompanyMember extends AggregateRoot {
  constructor(
    public readonly id: string,
    public readonly companyRif: Rif,
    public readonly userCedula: Cedula,
    public readonly companyRole: CompanyRole,
    public readonly licenseGrade: LicenseGrade | null,
    public readonly driverStatus: DriverStatus,
    public readonly verificationStatus: VerificationStatus,
    public readonly isActive: boolean,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(id, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public get isVerified(): boolean {
    return this.verificationStatus === 'VERIFIED';
  }

  public toSnapshot(): CarrierCompanyMemberSnapshot {
    return {
      id: this.id,
      companyRif: this.companyRif.value,
      userCedula: this.userCedula.value,
      companyRole: this.companyRole,
      licenseGrade: this.licenseGrade,
      driverStatus: this.driverStatus,
      verificationStatus: this.verificationStatus,
      isActive: this.isActive,
    };
  }

  public static fromSnapshot(s: CarrierCompanyMemberSnapshot): CarrierCompanyMember {
    return new CarrierCompanyMember(
      s.id,
      Rif.create(s.companyRif),
      Cedula.create(s.userCedula),
      s.companyRole,
      s.licenseGrade,
      s.driverStatus,
      s.verificationStatus,
      s.isActive,
    );
  }
}

/* ── shipper_profiles ───────────────────────────────────────────────────────── */
export interface ShipperProfileSnapshot {
  readonly rif: string;
  readonly userCedula: string;
  readonly verificationStatus: VerificationStatus;
}

export class ShipperProfile extends AggregateRoot {
  constructor(
    public readonly rif: Rif,
    public readonly userCedula: Cedula,
    public readonly verificationStatus: VerificationStatus,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(rif.value, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public toSnapshot(): ShipperProfileSnapshot {
    return {
      rif: this.rif.value,
      userCedula: this.userCedula.value,
      verificationStatus: this.verificationStatus,
    };
  }

  public static fromSnapshot(s: ShipperProfileSnapshot): ShipperProfile {
    return new ShipperProfile(Rif.create(s.rif), Cedula.create(s.userCedula), s.verificationStatus);
  }
}

/* ── vehicles / trailers ────────────────────────────────────────────────────── */
export interface VehicleSnapshot {
  readonly plate: string;
  readonly companyRif: string;
  readonly bodyType: VehicleBodyType;
  readonly maxWeightKg: string;
  readonly maxVolumeM3: string;
  readonly requiredLicenseGrade: LicenseGrade;
  readonly defaultDriverId: string | null;
  readonly isTractor: boolean;
  readonly verificationStatus: VerificationStatus;
  readonly operationalStatus: VehicleOperationalStatus;
}

export class Vehicle extends AggregateRoot {
  constructor(
    public readonly plate: Plate,
    public readonly companyRif: Rif,
    public readonly bodyType: VehicleBodyType,
    public readonly maxWeightKg: string,
    public readonly maxVolumeM3: string,
    public readonly requiredLicenseGrade: LicenseGrade,
    public readonly defaultDriverId: string | null,
    public readonly isTractor: boolean,
    public readonly verificationStatus: VerificationStatus,
    public readonly operationalStatus: VehicleOperationalStatus,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(plate.value, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public get isVerified(): boolean {
    return this.verificationStatus === 'VERIFIED';
  }

  public toSnapshot(): VehicleSnapshot {
    return {
      plate: this.plate.value,
      companyRif: this.companyRif.value,
      bodyType: this.bodyType,
      maxWeightKg: this.maxWeightKg,
      maxVolumeM3: this.maxVolumeM3,
      requiredLicenseGrade: this.requiredLicenseGrade,
      defaultDriverId: this.defaultDriverId,
      isTractor: this.isTractor,
      verificationStatus: this.verificationStatus,
      operationalStatus: this.operationalStatus,
    };
  }

  public static fromSnapshot(s: VehicleSnapshot): Vehicle {
    return new Vehicle(
      Plate.create(s.plate),
      Rif.create(s.companyRif),
      s.bodyType,
      s.maxWeightKg,
      s.maxVolumeM3,
      s.requiredLicenseGrade,
      s.defaultDriverId,
      s.isTractor,
      s.verificationStatus,
      s.operationalStatus,
    );
  }
}

export interface TrailerSnapshot {
  readonly plate: string;
  readonly companyRif: string;
  readonly bodyType: TrailerBodyType;
  readonly maxWeightKg: string;
  readonly verificationStatus: VerificationStatus;
}

export class Trailer extends AggregateRoot {
  constructor(
    public readonly plate: Plate,
    public readonly companyRif: Rif,
    public readonly bodyType: TrailerBodyType,
    public readonly maxWeightKg: string,
    public readonly verificationStatus: VerificationStatus,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(plate.value, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public toSnapshot(): TrailerSnapshot {
    return {
      plate: this.plate.value,
      companyRif: this.companyRif.value,
      bodyType: this.bodyType,
      maxWeightKg: this.maxWeightKg,
      verificationStatus: this.verificationStatus,
    };
  }

  public static fromSnapshot(s: TrailerSnapshot): Trailer {
    return new Trailer(
      Plate.create(s.plate),
      Rif.create(s.companyRif),
      s.bodyType,
      s.maxWeightKg,
      s.verificationStatus,
    );
  }
}

/* ── compliance_documents ──────────────────────────────────────────────────── */
export type DocumentSubject =
  | { readonly kind: 'COMPANY'; readonly id: string }
  | { readonly kind: 'SHIPPER'; readonly id: string }
  | { readonly kind: 'MEMBER'; readonly id: string }
  | { readonly kind: 'VEHICLE'; readonly id: string }
  | { readonly kind: 'TRAILER'; readonly id: string };

export interface ComplianceDocumentSnapshot {
  readonly id: string;
  readonly documentType: DocumentType;
  readonly subject: DocumentSubject;
  readonly s3Bucket: string;
  readonly s3Url: string;
  readonly issuedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly auditStatus: DocumentAuditStatus;
}

export class ComplianceDocument extends AggregateRoot {
  constructor(
    public readonly id: string,
    public readonly documentType: DocumentType,
    public readonly subject: DocumentSubject,
    public readonly s3Bucket: string,
    public readonly s3Url: string,
    public readonly issuedAt: Date | null,
    public readonly expiresAt: Date | null,
    public readonly auditStatus: DocumentAuditStatus,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(id, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public isExpired(at: Date): boolean {
    return this.expiresAt !== null && this.expiresAt.getTime() < at.getTime();
  }

  public toSnapshot(): ComplianceDocumentSnapshot {
    return {
      id: this.id,
      documentType: this.documentType,
      subject: this.subject,
      s3Bucket: this.s3Bucket,
      s3Url: this.s3Url,
      issuedAt: this.issuedAt,
      expiresAt: this.expiresAt,
      auditStatus: this.auditStatus,
    };
  }

  public static fromSnapshot(s: ComplianceDocumentSnapshot): ComplianceDocument {
    return new ComplianceDocument(
      s.id,
      s.documentType,
      s.subject,
      s.s3Bucket,
      s.s3Url,
      s.issuedAt,
      s.expiresAt,
      s.auditStatus,
    );
  }
}
