import {
  CarrierCompany,
  CarrierCompanyMember,
  ComplianceDocument,
  LegalSubject,
  ShipperProfile,
  Trailer,
  User,
  Vehicle,
} from './entities';

/**
 * Interfaces de repositorio PURAS (sin TypeORM ni TxContext).
 * La infraestructura obtiene el QueryRunner activo mediante AsyncLocalStorage,
 * por lo que las escrituras SÓLO pueden ocurrir dentro de `runInTransaction()`.
 */

export interface ILegalSubjectRepository {
  insert(subject: LegalSubject): Promise<void>;
  findByRif(rif: string): Promise<LegalSubject | null>;
}

export interface IUserRepository {
  insert(user: User): Promise<void>;
  findByCedula(cedula: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByIdentifier(identifier: string): Promise<User | null>;
}

/* ── Acceso con OpenStreetMap (OAuth 2.0) ──────────────────────────────────── */

/** Vínculo ya resuelto entre una cuenta de OSM y una cédula de CargooTruck. */
export interface OsmLink {
  readonly osmUserId: string;
  readonly displayName: string;
}

/**
 * Persistencia efímera del flujo OAuth: `state`, tokens de vinculación y
 * tickets de sesión. Los tres se guardan HASHEADOS y se consumen una sola vez.
 */
export interface IOsmAuthRepository {
  createState(tokenHash: string, expiresAt: Date): Promise<void>;
  /** `true` si el state existía, no había caducado y se eliminó en la misma operación. */
  consumeState(tokenHash: string, now: Date): Promise<boolean>;

  createLinkToken(
    tokenHash: string,
    osmUserId: string,
    displayName: string,
    expiresAt: Date,
  ): Promise<void>;
  consumeLinkToken(tokenHash: string, now: Date): Promise<OsmLink | null>;

  createTicket(tokenHash: string, userCedula: string, expiresAt: Date): Promise<void>;
  findTicket(tokenHash: string, now: Date): Promise<string | null>;
  consumeTicket(tokenHash: string, now: Date): Promise<boolean>;

  findCedulaByOsmId(osmUserId: string): Promise<string | null>;
  findLinkByCedula(cedula: string): Promise<OsmLink | null>;
  link(link: OsmLink, cedula: string, at: Date): Promise<void>;
  touchLogin(cedula: string, at: Date): Promise<void>;
}

export interface ICarrierCompanyRepository {
  insert(company: CarrierCompany): Promise<void>;
  findByRif(rif: string): Promise<CarrierCompany | null>;
  /** Cotejo KYC: una discrepancia de RIF verificada externamente bloquea la aprobación. */
  getIdentitySource(rif: string): Promise<string | null>;
  setVerification(
    rif: string,
    status: 'VERIFIED' | 'REJECTED',
    reviewerCedula: string,
    at: Date,
    reason: string | null,
  ): Promise<void>;
}

export interface ICarrierCompanyMemberRepository {
  insert(member: CarrierCompanyMember): Promise<void>;
  findById(id: string): Promise<CarrierCompanyMember | null>;
  findRolesForUser(companyRif: string, userCedula: string): Promise<readonly string[]>;
  listActiveForUser(userCedula: string): Promise<readonly CarrierMembershipAuthContext[]>;
  setVerification(id: string, status: 'VERIFIED' | 'REJECTED', at: Date): Promise<void>;
  updateReturnPreferences?(
    companyRif: string,
    userCedula: string,
    acceptsExtendedDetours: boolean,
    maxDetourKm: string,
  ): Promise<void>;
}

export interface CarrierMembershipAuthContext {
  readonly id: string;
  readonly companyRif: string;
  readonly companyRole: CarrierCompanyMember['companyRole'];
}

export interface IShipperProfileRepository {
  insert(profile: ShipperProfile): Promise<void>;
  findByRif(rif: string): Promise<ShipperProfile | null>;
  findByRifForUpdate(rif: string): Promise<ShipperProfile | null>;
  findByUserCedula(cedula: string): Promise<ShipperProfile | null>;
  setVerification(rif: string, status: 'VERIFIED' | 'REJECTED'): Promise<void>;
}

export interface IVehicleRepository {
  insert(vehicle: Vehicle): Promise<void>;
  findByPlate(plate: string): Promise<Vehicle | null>;
  setVerification(plate: string, status: 'VERIFIED' | 'REJECTED', at: Date): Promise<void>;
}

export interface ITrailerRepository {
  insert(trailer: Trailer): Promise<void>;
  findByPlate(plate: string): Promise<Trailer | null>;
  setVerification(plate: string, status: 'VERIFIED' | 'REJECTED', at: Date): Promise<void>;
}

export interface IComplianceDocumentRepository {
  insert(document: ComplianceDocument): Promise<void>;
  findById(id: string): Promise<ComplianceDocument | null>;
  listForCompany(rif: string): Promise<readonly ComplianceDocument[]>;
  listForShipper(rif: string): Promise<readonly ComplianceDocument[]>;
  listForMember(memberId: string): Promise<readonly ComplianceDocument[]>;
  listForVehicle(plate: string): Promise<readonly ComplianceDocument[]>;
  listForTrailer(plate: string): Promise<readonly ComplianceDocument[]>;
  /** Cola de revisión del ADMIN. */
  listPending(): Promise<readonly ComplianceDocument[]>;
  setAuditStatus(
    id: string,
    status: 'APPROVED' | 'REJECTED',
    reviewerCedula: string,
    at: Date,
    rejectionReason: string | null,
  ): Promise<void>;
  approveAll(ids: readonly string[], reviewerCedula: string, at: Date): Promise<void>;
}
