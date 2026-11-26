import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  DOMAIN_EVENT_BUS,
  ID_GENERATOR,
  IIdGenerator,
  IPasswordHasher,
  IRifCheckDigitCalculator,
  PASSWORD_HASHER,
  RIF_CHECK_DIGIT,
} from '@shared/application/ports/ports';
import {
  IDENTITY_LOOKUP,
  IIdentityLookupPort,
  LegalIdentitySnapshot,
} from '@shared/application/ports/identity-lookup.interface';
import {
  Cedula,
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  DuplicateBusinessKeyError,
  DriverStatus,
  EntityNotFoundError,
  GlobalRole,
  IdentitySource,
  LegalSubjectKind,
  Plate,
  Rif,
  VehicleOperationalStatus,
  VerificationStatus,
} from '@shared/domain';
import { IdentityLookupDeferredEvent } from '@modules/identity-lookup/domain';
import {
  CarrierCompany,
  CarrierCompanyMember,
  FreelanceCarrierRegisteredEvent,
  Vehicle,
  VehicleRegisteredEvent,
  LegalSubject,
  User,
  ICarrierCompanyMemberRepository,
  ICarrierCompanyRepository,
  ILegalSubjectRepository,
  IUserRepository,
  IVehicleRepository,
} from '../../domain';
import { RegisterFreelanceCarrierDto, VehicleDraftDto } from '../dto';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  LEGAL_SUBJECT_REPOSITORY,
  USER_REPOSITORY,
  VEHICLE_REPOSITORY,
} from '../tokens';

export interface RegisterFreelanceCarrierInput {
  readonly dto: RegisterFreelanceCarrierDto;
}

export interface RegisterFreelanceCarrierResult {
  readonly companyRif: string;
  readonly cedula: string;
  readonly ownerMemberId: string;
  readonly driverMemberId: string;
  readonly vehiclePlate: string | null;
  readonly identitySource: IdentitySource;
}

/**
 * REGLA DE DOMINIO: al registrar un freelancer se crea automáticamente su
 * `CarrierCompany` individual (`is_freelance_solo = true`) donde él mismo es
 * dueño Y chofer titular (dos memberships).
 *
 * El RIF es el OFICIAL devuelto por api.cedula.com.ve cuando hay `lookupId`;
 * si no, se deriva localmente con el algoritmo verificado (`ci_to_rif`).
 * ⚠️ La consulta externa ocurre ANTES de `runInTransaction()`: jamás HTTP
 * dentro de la transacción.
 */
@Injectable()
export class RegisterFreelanceCarrierUseCase
  implements UseCase<RegisterFreelanceCarrierInput, RegisterFreelanceCarrierResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(RIF_CHECK_DIGIT) private readonly checkDigit: IRifCheckDigitCalculator,
    @Inject(PASSWORD_HASHER) private readonly hasher: IPasswordHasher,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(IDENTITY_LOOKUP) private readonly identityLookup: IIdentityLookupPort,
    @Inject(LEGAL_SUBJECT_REPOSITORY) private readonly subjects: ILegalSubjectRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(CARRIER_COMPANY_REPOSITORY) private readonly companies: ICarrierCompanyRepository,
    @Inject(CARRIER_COMPANY_MEMBER_REPOSITORY) private readonly members: ICarrierCompanyMemberRepository,
    @Inject(VEHICLE_REPOSITORY) private readonly vehicles: IVehicleRepository,
  ) {}

  public async execute(input: RegisterFreelanceCarrierInput): Promise<RegisterFreelanceCarrierResult> {
    const cedula = Cedula.create(input.dto.cedula);

    // ── FASE 1 (fuera de la transacción): consumir el lookupId de un solo uso ──
    const identity = await this.resolveIdentity(input.dto.lookupId);

    const officialRif = this.resolveRif(cedula, identity);
    const legalName = identity?.fullName ?? input.dto.legalName;
    if (legalName === undefined || legalName.trim() === '') {
      throw new EntityNotFoundError('LegalName');
    }

    const identitySource: IdentitySource = identity?.source ?? 'MANUAL';
    const identityVerifiedAt =
      identity?.verifiedAt === null || identity?.verifiedAt === undefined
        ? null
        : new Date(identity.verifiedAt);
    const passwordHash = await this.hasher.hash(input.dto.password);

    // ── FASE 2: transacción ACID (sin ninguna llamada HTTP) ────────────────────
    return this.transactions.runInTransaction(async () => {
      if ((await this.subjects.findByRif(officialRif.value)) !== null) {
        throw new DuplicateBusinessKeyError('LegalSubject');
      }
      if ((await this.users.findByCedula(cedula.value)) !== null) {
        throw new DuplicateBusinessKeyError('User');
      }
      if ((await this.users.findByEmail(input.dto.email)) !== null) {
        throw new DuplicateBusinessKeyError('User');
      }

      const subject = new LegalSubject(
        officialRif,
        LegalSubjectKind.NATURAL,
        cedula,
        legalName,
        identitySource,
        identityVerifiedAt,
      );
      const user = new User(
        cedula,
        input.dto.email,
        input.dto.phone ?? null,
        passwordHash,
        GlobalRole.CARRIER_MEMBER,
        true,
        identity?.fullName ?? null,
        identitySource,
        identityVerifiedAt,
      );
      const company = new CarrierCompany(
        officialRif,
        true,
        VerificationStatus.PENDING_VERIFICATION,
        null,
        null,
      );

      await this.subjects.insert(subject);
      await this.users.insert(user);
      await this.companies.insert(company);

      const ownerMemberId = this.ids.newId();
      const driverMemberId = this.ids.newId();
      await this.members.insert(
        new CarrierCompanyMember(
          ownerMemberId,
          officialRif,
          cedula,
          CompanyRole.COMPANY_OWNER,
          input.dto.licenseGrade,
          DriverStatus.AVAILABLE,
          VerificationStatus.PENDING_VERIFICATION,
          true,
        ),
      );
      await this.members.insert(
        new CarrierCompanyMember(
          driverMemberId,
          officialRif,
          cedula,
          CompanyRole.COMPANY_DRIVER,
          input.dto.licenseGrade,
          DriverStatus.AVAILABLE,
          VerificationStatus.PENDING_VERIFICATION,
          true,
        ),
      );

      let vehiclePlate: string | null = null;
      const domainEvents: DomainEvent[] = [new FreelanceCarrierRegisteredEvent(officialRif.value)];

      if (input.dto.vehicle !== undefined) {
        const vehicle = this.buildVehicle(input.dto.vehicle, officialRif, driverMemberId);
        await this.vehicles.insert(vehicle);
        vehiclePlate = vehicle.plate.value;
        domainEvents.push(new VehicleRegisteredEvent(vehicle.plate.value, officialRif.value));
      }

      // Diferido → Outbox → relay → cola identity-lookup-retry.
      if (identitySource === 'PENDING') {
        domainEvents.push(
          new IdentityLookupDeferredEvent(cedula.value, officialRif.value),
        );
      }

      await this.events.publish(domainEvents, officialRif.value);

      return {
        companyRif: officialRif.value,
        cedula: cedula.value,
        ownerMemberId,
        driverMemberId,
        vehiclePlate,
        identitySource,
      };
    }, officialRif.value);
  }

  /**
   * `lookupId` es de UN SOLO USO (GETDEL). Si no viene, expiró o ya se consumió,
   * el registro cae a modo MANUAL sin bloquear al usuario.
   */
  private async resolveIdentity(lookupId: string | undefined): Promise<LegalIdentitySnapshot | null> {
    if (lookupId === undefined || lookupId === '') return null;
    try {
      return await this.identityLookup.consume(lookupId);
    } catch {
      return null;
    }
  }

  /**
   * El RIF oficial manda. Se acepta SÓLO si es coherente con la cédula
   * (letra + 8 dígitos), protegiendo `chk_natural_rif_from_cedula`.
   * En caso contrario se deriva localmente y se marca la identidad PENDING.
   */
  private resolveRif(cedula: Cedula, identity: LegalIdentitySnapshot | null): Rif {
    if (identity?.rif !== null && identity?.rif !== undefined) {
      try {
        const candidate = Rif.create(identity.rif);
        if (candidate.matchesCedula(cedula) && candidate.letter === cedula.letter) {
          return candidate;
        }
      } catch {
        // Valor inválido del proveedor → fallback local.
      }
    }
    return Rif.fromCedula(cedula, this.checkDigit.compute);
  }

  private buildVehicle(draft: VehicleDraftDto, rif: Rif, defaultDriverId: string): Vehicle {
    return new Vehicle(
      Plate.create(draft.plate),
      rif,
      draft.bodyType,
      draft.maxWeightKg,
      draft.maxVolumeM3,
      draft.requiredLicenseGrade,
      defaultDriverId,
      draft.isTractor ?? draft.bodyType === 'CHUTO',
      VerificationStatus.PENDING_VERIFICATION,
      VehicleOperationalStatus.AVAILABLE_IDLE,
    );
  }
}
