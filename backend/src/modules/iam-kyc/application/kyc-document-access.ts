import { ActorContext, requireCompanyRole, requireTenant } from '@shared/application/actor-context';
import {
  CompanyMismatchDomainError,
  CompanyRole,
  EntityNotFoundError,
  GlobalRole,
  Plate,
  Rif,
} from '@shared/domain';
import {
  ComplianceDocument,
  DocumentSubject,
  ICarrierCompanyMemberRepository,
  ICarrierCompanyRepository,
  IComplianceDocumentRepository,
  IShipperProfileRepository,
  ITrailerRepository,
  IVehicleRepository,
} from '../domain';
import { KycEntityType } from './dto';

const MEMBER_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Repositorios de lectura necesarios para comprobar pertenencia al tenant. */
export interface KycEntityRepositories {
  readonly companies: ICarrierCompanyRepository;
  readonly shippers: IShipperProfileRepository;
  readonly members: ICarrierCompanyMemberRepository;
  readonly vehicles: IVehicleRepository;
  readonly trailers: ITrailerRepository;
}

/**
 * Normaliza `entityId` SEGÚN el tipo de entidad. No se usa `normalizeBusinessKey()`
 * de forma indiscriminada porque para MEMBER el id es un UUID y sus guiones son
 * significativos.
 */
export function normalizeKycEntityId(entityType: KycEntityType, raw: string): string {
  switch (entityType) {
    case KycEntityType.CARRIER_COMPANY:
    case KycEntityType.SHIPPER_PROFILE:
      return Rif.create(raw).value;
    case KycEntityType.VEHICLE:
    case KycEntityType.TRAILER:
      return Plate.create(raw).value;
    case KycEntityType.MEMBER: {
      const value = raw.trim();
      if (!MEMBER_UUID_RE.test(value)) throw new EntityNotFoundError('CarrierCompanyMember');
      return value;
    }
    default:
      throw new EntityNotFoundError('KycEntity');
  }
}

/** Mapea el tipo de KYC a la columna polimórfica de `compliance_documents`. */
export function toDocumentSubject(
  entityType: KycEntityType,
  entityId: string,
): DocumentSubject {
  switch (entityType) {
    case KycEntityType.CARRIER_COMPANY:
      return { kind: 'COMPANY', id: entityId };
    case KycEntityType.SHIPPER_PROFILE:
      return { kind: 'SHIPPER', id: entityId };
    case KycEntityType.MEMBER:
      return { kind: 'MEMBER', id: entityId };
    case KycEntityType.VEHICLE:
      return { kind: 'VEHICLE', id: entityId };
    case KycEntityType.TRAILER:
      return { kind: 'TRAILER', id: entityId };
    default:
      throw new EntityNotFoundError('KycEntity');
  }
}

/**
 * Aislamiento multi-tenant. Un actor sólo puede registrar/consultar documentos
 * de entidades que pertenezcan a SU empresa. El ADMIN puede revisar cualquiera.
 * Devuelve el `tenantId` para el Outbox (`null` para ADMIN).
 *
 * Los SHIPPER no tienen `companyRoles`, por eso la comprobación de rol de empresa
 * se aplica únicamente a las entidades del transportista.
 */
export async function assertDocumentAccess(
  actor: ActorContext,
  entityType: KycEntityType,
  entityId: string,
  repos: KycEntityRepositories,
): Promise<string | null> {
  if (actor.globalRole === GlobalRole.ADMIN) return null;

  const tenant = requireTenant(actor);
  if (entityType !== KycEntityType.SHIPPER_PROFILE) {
    requireCompanyRole(actor, [CompanyRole.COMPANY_OWNER, CompanyRole.FLEET_DISPATCHER]);
  }

  switch (entityType) {
    case KycEntityType.CARRIER_COMPANY: {
      if (entityId !== tenant) throw new CompanyMismatchDomainError('Empresa transportista');
      if ((await repos.companies.findByRif(entityId)) === null) {
        throw new EntityNotFoundError('CarrierCompany');
      }
      break;
    }
    case KycEntityType.SHIPPER_PROFILE: {
      if (entityId !== tenant) throw new CompanyMismatchDomainError('Perfil de industria');
      if ((await repos.shippers.findByRif(entityId)) === null) {
        throw new EntityNotFoundError('ShipperProfile');
      }
      break;
    }
    case KycEntityType.MEMBER: {
      const member = await repos.members.findById(entityId);
      if (member === null) throw new EntityNotFoundError('CarrierCompanyMember');
      if (member.companyRif.value !== tenant) {
        throw new CompanyMismatchDomainError('Miembro de flota');
      }
      break;
    }
    case KycEntityType.VEHICLE: {
      const vehicle = await repos.vehicles.findByPlate(entityId);
      if (vehicle === null) throw new EntityNotFoundError('Vehicle');
      if (vehicle.companyRif.value !== tenant) {
        throw new CompanyMismatchDomainError('Vehículo');
      }
      break;
    }
    case KycEntityType.TRAILER: {
      const trailer = await repos.trailers.findByPlate(entityId);
      if (trailer === null) throw new EntityNotFoundError('Trailer');
      if (trailer.companyRif.value !== tenant) {
        throw new CompanyMismatchDomainError('Remolque');
      }
      break;
    }
    default:
      throw new EntityNotFoundError('KycEntity');
  }
  return tenant;
}

/** Despacha la lectura al método de repositorio adecuado (mismo switch que el KYC). */
export function listDocumentsFor(
  entityType: KycEntityType,
  entityId: string,
  documents: IComplianceDocumentRepository,
): Promise<readonly ComplianceDocument[]> {
  switch (entityType) {
    case KycEntityType.CARRIER_COMPANY:
      return documents.listForCompany(entityId);
    case KycEntityType.SHIPPER_PROFILE:
      return documents.listForShipper(entityId);
    case KycEntityType.MEMBER:
      return documents.listForMember(entityId);
    case KycEntityType.VEHICLE:
      return documents.listForVehicle(entityId);
    case KycEntityType.TRAILER:
      return documents.listForTrailer(entityId);
    default:
      throw new EntityNotFoundError('KycEntity');
  }
}
