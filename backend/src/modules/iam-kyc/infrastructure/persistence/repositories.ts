import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import { WriteOutsideTransactionError } from '@shared/domain/errors';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import { IVerificationQuery, VerificationSnapshot } from '../../application/ports/verification-query.interface';
import {
  CarrierCompany,
  CarrierCompanyMember,
  CarrierMembershipAuthContext,
  ComplianceDocument,
  DocumentSubject,
  ICarrierCompanyMemberRepository,
  ICarrierCompanyRepository,
  IComplianceDocumentRepository,
  ILegalSubjectRepository,
  IShipperProfileRepository,
  ITrailerRepository,
  IUserRepository,
  IVehicleRepository,
  LegalSubject,
  ShipperProfile,
  Trailer,
  User,
  Vehicle,
} from '../../domain';

type Row = Record<string, unknown>;

function toDate(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value : new Date(String(value));
}

function str(value: unknown): string {
  return String(value);
}

/**
 * ÚNICO punto de acceso SQL del módulo.
 * - Lee con el QueryRunner de la transacción activa (AsyncLocalStorage) o con DataSource.
 * - EXIGE transacción para escribir: imposible mutar fuera de `runInTransaction()`.
 * Se inyecta por CLASE (no hay herencia de constructores → no se pierden metadatos DI).
 */
@Injectable()
export class SqlGateway {
  constructor(
    @Inject(DATA_SOURCE) private readonly dataSource: DataSource,
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
  ) {}

  public async read<T extends Row = Row>(sql: string, params: readonly unknown[] = []): Promise<T[]> {
    const runner = this.transactions.currentRunner();
    if (runner !== null) {
      const rows = await runner.query(sql, params);
      return (Array.isArray(rows) ? rows : []) as T[];
    }
    const rows = await this.dataSource.query(sql, params as unknown[]);
    return (Array.isArray(rows) ? rows : []) as T[];
  }

  public async write(sql: string, params: readonly unknown[] = []): Promise<void> {
    const runner = this.transactions.currentRunner();
    if (runner === null) throw new WriteOutsideTransactionError();
    await runner.query(sql, params);
  }

  /** `INSERT/DELETE ... RETURNING`: exige transacción, igual que `write`. */
  public async writeReturning<T extends Row = Row>(
    sql: string,
    params: readonly unknown[] = [],
  ): Promise<T[]> {
    const runner = this.transactions.currentRunner();
    if (runner === null) throw new WriteOutsideTransactionError();
    const result: unknown = await runner.query(sql, params);

    // TypeORM/Postgres devuelve `[filas, rowCount]` para DELETE/UPDATE con
    // RETURNING, y sólo `filas` para SELECT. Se normaliza a filas siempre.
    if (
      Array.isArray(result) &&
      Array.isArray(result[0]) &&
      typeof result[1] === 'number'
    ) {
      return result[0] as T[];
    }
    return (Array.isArray(result) ? result : []) as T[];
  }
}

/* ── legal_subjects ─────────────────────────────────────────────────────────── */
@Injectable()
export class LegalSubjectRepository implements ILegalSubjectRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async insert(subject: LegalSubject): Promise<void> {
    const s = subject.toSnapshot();
    await this.sql.write(
      `INSERT INTO legal_subjects
         (rif, kind, cedula, legal_name, identity_source, identity_verified_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        s.rif,
        s.kind,
        s.cedula,
        s.legalName,
        s.identitySource,
        s.identityVerifiedAt,
      ],
    );
  }

  public async findByRif(rif: string): Promise<LegalSubject | null> {
    const rows = await this.sql.read('SELECT * FROM legal_subjects WHERE rif = $1', [rif]);
    const row = rows[0];
    if (row === undefined) return null;
    return LegalSubject.fromSnapshot({
      rif: str(row.rif),
      kind: str(row.kind) as never,
      cedula: row.cedula === null ? null : str(row.cedula),
      legalName: str(row.legal_name),
      identitySource: str(row.identity_source) as never,
      identityVerifiedAt: toDate(row.identity_verified_at),
    });
  }
}

/* ── users ──────────────────────────────────────────────────────────────────── */
@Injectable()
export class UserRepository implements IUserRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async insert(user: User): Promise<void> {
    const s = user.toSnapshot();
    await this.sql.write(
      `INSERT INTO users
         (cedula, email, phone, password_hash, global_role, is_active,
          full_name, identity_source, identity_verified_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        s.cedula,
        s.email,
        s.phone,
        s.passwordHash,
        s.globalRole,
        s.isActive,
        s.fullName,
        s.identitySource,
        s.identityVerifiedAt,
      ],
    );
  }

  private map(row: Row): User {
    return User.fromSnapshot({
      cedula: str(row.cedula),
      email: str(row.email),
      phone: row.phone === null ? null : str(row.phone),
      passwordHash: str(row.password_hash),
      globalRole: str(row.global_role) as never,
      isActive: row.is_active === true,
      fullName: row.full_name === null || row.full_name === undefined ? null : str(row.full_name),
      identitySource: str(row.identity_source) as never,
      identityVerifiedAt: toDate(row.identity_verified_at),
    });
  }

  public async findByCedula(cedula: string): Promise<User | null> {
    const rows = await this.sql.read('SELECT * FROM users WHERE cedula = $1', [cedula]);
    return rows[0] === undefined ? null : this.map(rows[0]);
  }

  public async findByEmail(email: string): Promise<User | null> {
    const rows = await this.sql.read('SELECT * FROM users WHERE lower(email) = lower($1)', [email]);
    return rows[0] === undefined ? null : this.map(rows[0]);
  }

  public async findByIdentifier(identifier: string): Promise<User | null> {
    const rows = await this.sql.read(
      'SELECT * FROM users WHERE upper(cedula) = upper($1) OR lower(email) = lower($1) LIMIT 1',
      [identifier.trim()],
    );
    return rows[0] === undefined ? null : this.map(rows[0]);
  }
}

/* ── carrier_companies ──────────────────────────────────────────────────────── */
@Injectable()
export class CarrierCompanyRepository implements ICarrierCompanyRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async insert(company: CarrierCompany): Promise<void> {
    const s = company.toSnapshot();
    await this.sql.write(
      `INSERT INTO carrier_companies
         (rif, is_freelance_solo, verification_status, verified_at, rejection_reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [s.rif, s.isFreelanceSolo, s.verificationStatus, s.verifiedAt, s.rejectionReason],
    );
  }

  public async findByRif(rif: string): Promise<CarrierCompany | null> {
    const rows = await this.sql.read('SELECT * FROM carrier_companies WHERE rif = $1', [this.normalize(rif)]);
    const row = rows[0];
    if (row === undefined) return null;
    return CarrierCompany.fromSnapshot({
      rif: str(row.rif),
      isFreelanceSolo: row.is_freelance_solo === true,
      verificationStatus: str(row.verification_status) as never,
      verifiedAt: toDate(row.verified_at),
      rejectionReason: row.rejection_reason === null ? null : str(row.rejection_reason),
    });
  }

  public async getIdentitySource(rif: string): Promise<string | null> {
    const rows = await this.sql.read(
      `SELECT s.identity_source
         FROM legal_subjects s
         JOIN carrier_companies c ON c.rif = s.rif
        WHERE c.rif = $1`,
      [this.normalize(rif)],
    );
    const value = rows[0]?.identity_source;
    return value === undefined || value === null ? null : str(value);
  }

  public async setVerification(
    rif: string,
    status: 'VERIFIED' | 'REJECTED',
    reviewerCedula: string,
    at: Date,
    reason: string | null,
  ): Promise<void> {
    await this.sql.write(
      `UPDATE carrier_companies
          SET verification_status = $2, verified_at = $3, verified_by = $4, rejection_reason = $5
        WHERE rif = $1`,
      [this.normalize(rif), status, at, reviewerCedula, reason],
    );
  }

  private normalize(rif: string): string {
    return rif.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
}

/* ── carrier_company_members ────────────────────────────────────────────────── */
@Injectable()
export class CarrierCompanyMemberRepository implements ICarrierCompanyMemberRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async insert(member: CarrierCompanyMember): Promise<void> {
    const s = member.toSnapshot();
    await this.sql.write(
      `INSERT INTO carrier_company_members
         (id, company_id, user_id, company_role, license_grade, driver_status,
          verification_status, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        s.id,
        s.companyRif,
        s.userCedula,
        s.companyRole,
        s.licenseGrade,
        s.driverStatus,
        s.verificationStatus,
        s.isActive,
      ],
    );
  }

  private map(row: Row): CarrierCompanyMember {
    return CarrierCompanyMember.fromSnapshot({
      id: str(row.id),
      companyRif: str(row.company_id),
      userCedula: str(row.user_id),
      companyRole: str(row.company_role) as never,
      licenseGrade: row.license_grade === null ? null : (str(row.license_grade) as never),
      driverStatus: str(row.driver_status) as never,
      verificationStatus: str(row.verification_status) as never,
      isActive: row.is_active === true,
    });
  }

  public async findById(id: string): Promise<CarrierCompanyMember | null> {
    const rows = await this.sql.read('SELECT * FROM carrier_company_members WHERE id = $1', [id]);
    return rows[0] === undefined ? null : this.map(rows[0]);
  }

  public async findRolesForUser(companyRif: string, userCedula: string): Promise<readonly string[]> {
    const rows = await this.sql.read(
      `SELECT company_role FROM carrier_company_members
        WHERE company_id = $1 AND user_id = $2 AND is_active = TRUE`,
      [companyRif, userCedula],
    );
    return rows.map((r) => str(r.company_role));
  }

  public async listActiveForUser(
    userCedula: string,
  ): Promise<readonly CarrierMembershipAuthContext[]> {
    const rows = await this.sql.read(
      `SELECT id, company_id, company_role
         FROM carrier_company_members
        WHERE user_id = $1 AND is_active = TRUE
        ORDER BY company_id, id`,
      [userCedula],
    );
    return rows.map((row) => ({
      id: str(row.id),
      companyRif: str(row.company_id),
      companyRole: str(row.company_role) as CarrierCompanyMember['companyRole'],
    }));
  }

  public async setVerification(id: string, status: 'VERIFIED' | 'REJECTED', at: Date): Promise<void> {
    await this.sql.write(
      'UPDATE carrier_company_members SET verification_status = $2, verified_at = $3 WHERE id = $1',
      [id, status, at],
    );
  }

  public async updateReturnPreferences(
    companyRif: string,
    userCedula: string,
    acceptsExtendedDetours: boolean,
    maxDetourKm: string,
  ): Promise<void> {
    await this.sql.write(
      `UPDATE carrier_company_members
          SET accepts_extended_detours = $3, max_detour_km = $4
        WHERE company_id = $1 AND user_id = $2 AND is_active = TRUE`,
      [companyRif, userCedula, acceptsExtendedDetours, maxDetourKm],
    );
  }
}

/* ── shipper_profiles ───────────────────────────────────────────────────────── */
@Injectable()
export class ShipperProfileRepository implements IShipperProfileRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async insert(profile: ShipperProfile): Promise<void> {
    const s = profile.toSnapshot();
    await this.sql.write(
      'INSERT INTO shipper_profiles (rif, user_cedula, verification_status) VALUES ($1, $2, $3)',
      [s.rif, s.userCedula, s.verificationStatus],
    );
  }

  public async findByRif(rif: string): Promise<ShipperProfile | null> {
    const rows = await this.sql.read('SELECT * FROM shipper_profiles WHERE rif = $1', [rif]);
    return this.mapProfile(rows[0]);
  }

  public async findByRifForUpdate(rif: string): Promise<ShipperProfile | null> {
    const rows = await this.sql.read(
      'SELECT * FROM shipper_profiles WHERE rif = $1 FOR UPDATE',
      [rif],
    );
    return this.mapProfile(rows[0]);
  }

  private mapProfile(row: Row | undefined): ShipperProfile | null {
    if (row === undefined) return null;
    return ShipperProfile.fromSnapshot({
      rif: str(row.rif),
      userCedula: str(row.user_cedula),
      verificationStatus: str(row.verification_status) as never,
    });
  }

  public async findByUserCedula(cedula: string): Promise<ShipperProfile | null> {
    const rows = await this.sql.read('SELECT * FROM shipper_profiles WHERE user_cedula = $1', [cedula]);
    return this.mapProfile(rows[0]);
  }

  public async setVerification(rif: string, status: 'VERIFIED' | 'REJECTED'): Promise<void> {
    await this.sql.write(
      'UPDATE shipper_profiles SET verification_status = $2 WHERE rif = $1',
      [rif, status],
    );
  }
}

/* ── vehicles ───────────────────────────────────────────────────────────────── */
@Injectable()
export class VehicleRepository implements IVehicleRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async insert(vehicle: Vehicle): Promise<void> {
    const s = vehicle.toSnapshot();
    await this.sql.write(
      `INSERT INTO vehicles
         (plate, company_id, body_type, max_weight_kg, max_volume_m3,
          required_license_grade, default_driver_id, is_tractor,
          verification_status, operational_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        s.plate,
        s.companyRif,
        s.bodyType,
        s.maxWeightKg,
        s.maxVolumeM3,
        s.requiredLicenseGrade,
        s.defaultDriverId,
        s.isTractor,
        s.verificationStatus,
        s.operationalStatus,
      ],
    );
  }

  public async findByPlate(plate: string): Promise<Vehicle | null> {
    const rows = await this.sql.read('SELECT * FROM vehicles WHERE plate = $1', [plate]);
    const row = rows[0];
    if (row === undefined) return null;
    return Vehicle.fromSnapshot({
      plate: str(row.plate),
      companyRif: str(row.company_id),
      bodyType: str(row.body_type) as never,
      maxWeightKg: str(row.max_weight_kg),
      maxVolumeM3: str(row.max_volume_m3),
      requiredLicenseGrade: str(row.required_license_grade) as never,
      defaultDriverId: row.default_driver_id === null ? null : str(row.default_driver_id),
      isTractor: row.is_tractor === true,
      verificationStatus: str(row.verification_status) as never,
      operationalStatus: str(row.operational_status) as never,
    });
  }

  public async setVerification(
    plate: string,
    status: 'VERIFIED' | 'REJECTED',
    _at: Date,
  ): Promise<void> {
    await this.sql.write('UPDATE vehicles SET verification_status = $2 WHERE plate = $1', [
      plate,
      status,
    ]);
  }
}

/* ── trailers ───────────────────────────────────────────────────────────────── */
@Injectable()
export class TrailerRepository implements ITrailerRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async insert(trailer: Trailer): Promise<void> {
    const s = trailer.toSnapshot();
    await this.sql.write(
      `INSERT INTO trailers (plate, company_id, body_type, max_weight_kg, verification_status)
       VALUES ($1, $2, $3, $4, $5)`,
      [s.plate, s.companyRif, s.bodyType, s.maxWeightKg, s.verificationStatus],
    );
  }

  public async findByPlate(plate: string): Promise<Trailer | null> {
    const rows = await this.sql.read('SELECT * FROM trailers WHERE plate = $1', [plate]);
    const row = rows[0];
    if (row === undefined) return null;
    return Trailer.fromSnapshot({
      plate: str(row.plate),
      companyRif: str(row.company_id),
      bodyType: str(row.body_type) as never,
      maxWeightKg: str(row.max_weight_kg),
      verificationStatus: str(row.verification_status) as never,
    });
  }

  public async setVerification(
    plate: string,
    status: 'VERIFIED' | 'REJECTED',
    _at: Date,
  ): Promise<void> {
    await this.sql.write('UPDATE trailers SET verification_status = $2 WHERE plate = $1', [
      plate,
      status,
    ]);
  }
}

/* ── compliance_documents ──────────────────────────────────────────────────── */
type DocumentSubjectColumn = 'company_id' | 'shipper_id' | 'member_id' | 'vehicle_id' | 'trailer_id';

@Injectable()
export class ComplianceDocumentRepository implements IComplianceDocumentRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async insert(document: ComplianceDocument): Promise<void> {
    const s = document.toSnapshot();
    const subject = s.subject;
    await this.sql.write(
      `INSERT INTO compliance_documents
         (id, document_type, company_id, shipper_id, member_id, vehicle_id, trailer_id,
          s3_bucket, s3_url, issued_at, expires_at, audit_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        s.id,
        s.documentType,
        subject.kind === 'COMPANY' ? subject.id : null,
        subject.kind === 'SHIPPER' ? subject.id : null,
        subject.kind === 'MEMBER' ? subject.id : null,
        subject.kind === 'VEHICLE' ? subject.id : null,
        subject.kind === 'TRAILER' ? subject.id : null,
        s.s3Bucket,
        s.s3Url,
        s.issuedAt,
        s.expiresAt,
        s.auditStatus,
      ],
    );
  }

  private map(row: Row): ComplianceDocument {
    let subject: DocumentSubject;
    if (row.company_id !== null && row.company_id !== undefined) {
      subject = { kind: 'COMPANY', id: str(row.company_id) };
    } else if (row.shipper_id !== null && row.shipper_id !== undefined) {
      subject = { kind: 'SHIPPER', id: str(row.shipper_id) };
    } else if (row.member_id !== null && row.member_id !== undefined) {
      subject = { kind: 'MEMBER', id: str(row.member_id) };
    } else if (row.vehicle_id !== null && row.vehicle_id !== undefined) {
      subject = { kind: 'VEHICLE', id: str(row.vehicle_id) };
    } else {
      subject = { kind: 'TRAILER', id: str(row.trailer_id) };
    }
    return ComplianceDocument.fromSnapshot({
      id: str(row.id),
      documentType: str(row.document_type) as never,
      subject,
      s3Bucket: str(row.s3_bucket),
      s3Url: str(row.s3_url),
      issuedAt: toDate(row.issued_at),
      expiresAt: toDate(row.expires_at),
      auditStatus: str(row.audit_status) as never,
    });
  }

  private async listBy(column: DocumentSubjectColumn, value: string): Promise<readonly ComplianceDocument[]> {
    const rows = await this.sql.read(
      `SELECT * FROM compliance_documents WHERE ${column} = $1 ORDER BY created_at`,
      [value],
    );
    return rows.map((r) => this.map(r));
  }

  public listForCompany(rif: string): Promise<readonly ComplianceDocument[]> {
    return this.listBy('company_id', rif);
  }
  public listForShipper(rif: string): Promise<readonly ComplianceDocument[]> {
    return this.listBy('shipper_id', rif);
  }
  public listForMember(memberId: string): Promise<readonly ComplianceDocument[]> {
    return this.listBy('member_id', memberId);
  }
  public listForVehicle(plate: string): Promise<readonly ComplianceDocument[]> {
    return this.listBy('vehicle_id', plate);
  }
  public listForTrailer(plate: string): Promise<readonly ComplianceDocument[]> {
    return this.listBy('trailer_id', plate);
  }

  public async findById(id: string): Promise<ComplianceDocument | null> {
    const rows = await this.sql.read(
      'SELECT * FROM compliance_documents WHERE id = $1',
      [id],
    );
    return rows[0] === undefined ? null : this.map(rows[0]);
  }

  public async listPending(): Promise<readonly ComplianceDocument[]> {
    const rows = await this.sql.read(
      `SELECT * FROM compliance_documents
        WHERE audit_status = 'PENDING_REVIEW' ORDER BY created_at`,
    );
    return rows.map((r) => this.map(r));
  }

  public async setAuditStatus(
    id: string,
    status: 'APPROVED' | 'REJECTED',
    reviewerCedula: string,
    at: Date,
    rejectionReason: string | null,
  ): Promise<void> {
    await this.sql.write(
      `UPDATE compliance_documents
          SET audit_status = $2, reviewed_by = $3, reviewed_at = $4,
              rejection_reason = $5
        WHERE id = $1`,
      [id, status, reviewerCedula, at, rejectionReason],
    );
  }

  public async approveAll(
    ids: readonly string[],
    reviewerCedula: string,
    at: Date,
  ): Promise<void> {
    if (ids.length === 0) return;
    await this.sql.write(
      `UPDATE compliance_documents
          SET audit_status = 'APPROVED', reviewed_by = $2, reviewed_at = $3
        WHERE id = ANY($1::uuid[])`,
      [ids, reviewerCedula, at],
    );
  }
}

/* ── Verificación para el Guard (sólo lectura) ──────────────────────────────── */
@Injectable()
export class VerificationQuery implements IVerificationQuery {
  constructor(private readonly sql: SqlGateway) {}

  public async resolve(
    companyRif: string,
    vehiclePlate?: string,
    trailerPlate?: string,
    memberId?: string,
  ): Promise<VerificationSnapshot> {
    const company = await this.sql.read(
      'SELECT verification_status FROM carrier_companies WHERE rif = $1',
      [companyRif],
    );
    const member =
      memberId === undefined
        ? []
        : await this.sql.read(
            'SELECT verification_status FROM carrier_company_members WHERE id = $1',
            [memberId],
          );
    const vehicle =
      vehiclePlate === undefined
        ? []
        : await this.sql.read('SELECT verification_status FROM vehicles WHERE plate = $1', [
            vehiclePlate,
          ]);
    const trailer =
      trailerPlate === undefined
        ? []
        : await this.sql.read('SELECT verification_status FROM trailers WHERE plate = $1', [
            trailerPlate,
          ]);

    const isVerified = (rows: readonly Row[]): boolean =>
      rows[0] !== undefined && rows[0].verification_status === 'VERIFIED';

    return {
      companyVerified: isVerified(company),
      memberVerified: memberId === undefined ? true : isVerified(member),
      vehicleVerified: vehiclePlate === undefined ? true : isVerified(vehicle),
      trailerVerified: trailerPlate === undefined ? true : isVerified(trailer),
    };
  }
}
