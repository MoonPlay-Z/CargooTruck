import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  DOMAIN_EVENT_BUS,
  ID_GENERATOR,
  IIdGenerator,
  IPasswordHasher,
  PASSWORD_HASHER,
} from '@shared/application/ports/ports';
import {
  Cedula,
  CompanyRole,
  DomainEventBus,
  DriverStatus,
  DuplicateBusinessKeyError,
  EntityNotFoundError,
  GlobalRole,
  hasValidRifCheckDigit,
  IdentitySource,
  InvalidRifCheckDigitDomainError,
  LegalSubjectKind,
  Rif,
  VerificationStatus,
} from '@shared/domain';
import {
  IRifLookupPort,
  RIF_LOOKUP_PORT,
} from '@modules/rif-registry/application/ports';
import { RifRegistrySnapshot } from '@modules/rif-registry/domain';
import {
  CarrierCompany,
  CarrierCompanyMember,
  ICarrierCompanyMemberRepository,
  ICarrierCompanyRepository,
  ILegalSubjectRepository,
  IUserRepository,
  LegalSubject,
  FleetMemberAddedEvent,
  TransportCompanyRegisteredEvent,
  User,
} from '../../domain';
import { RegisterTransportCompanyDto } from '../dto';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  LEGAL_SUBJECT_REPOSITORY,
  USER_REPOSITORY,
} from '../tokens';

export interface RegisterTransportCompanyInput {
  readonly dto: RegisterTransportCompanyDto;
}

export interface RegisterTransportCompanyResult {
  readonly companyRif: string;
  readonly ownerCedula: string;
  readonly ownerMemberId: string;
  readonly identitySource: IdentitySource;
}

/** Empresa transportista (tenant organizacional) + su COMPANY_OWNER. */
@Injectable()
export class RegisterTransportCompanyUseCase
  implements UseCase<RegisterTransportCompanyInput, RegisterTransportCompanyResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(PASSWORD_HASHER) private readonly hasher: IPasswordHasher,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(LEGAL_SUBJECT_REPOSITORY) private readonly subjects: ILegalSubjectRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(CARRIER_COMPANY_REPOSITORY) private readonly companies: ICarrierCompanyRepository,
    @Inject(CARRIER_COMPANY_MEMBER_REPOSITORY) private readonly members: ICarrierCompanyMemberRepository,
    @Inject(RIF_LOOKUP_PORT) private readonly rifLookup: IRifLookupPort,
  ) {}

  public async execute(input: RegisterTransportCompanyInput): Promise<RegisterTransportCompanyResult> {
    const rif = Rif.create(input.dto.rif);
    if (!hasValidRifCheckDigit(rif.value)) throw new InvalidRifCheckDigitDomainError();
    const cedula = Cedula.create(input.dto.ownerCedula);
    const passwordHash = await this.hasher.hash(input.dto.ownerPassword);

    // FASE 1 (fuera de la transacción): consumir el lookupId de SENIAT.
    // Es un GETDEL en Redis; NUNCA hay HTTP dentro de runInTransaction().
    const snapshot = await this.resolveRifLookup(input.dto.rifLookupId, rif.value);
    const legalName = snapshot?.legalName ?? input.dto.legalName;
    if (legalName === undefined || legalName.trim() === '') {
      throw new EntityNotFoundError('LegalName');
    }
    const identitySource: IdentitySource =
      snapshot?.outcome === 'FOUND'
        ? IdentitySource.EXTERNALLY_VERIFIED
        : IdentitySource.MANUAL;
    const identityVerifiedAt =
      snapshot?.outcome === 'FOUND' ? new Date(snapshot.checkedAt) : null;

    return this.transactions.runInTransaction(async () => {
      if ((await this.subjects.findByRif(rif.value)) !== null) {
        throw new DuplicateBusinessKeyError('LegalSubject');
      }

      if ((await this.users.findByCedula(cedula.value)) !== null) {
        throw new DuplicateBusinessKeyError('User');
      }
      if ((await this.users.findByEmail(input.dto.ownerEmail)) !== null) {
        throw new DuplicateBusinessKeyError('User');
      }
      await this.users.insert(
        new User(
          cedula,
          input.dto.ownerEmail,
          input.dto.ownerPhone ?? null,
          passwordHash,
          GlobalRole.CARRIER_MEMBER,
          true,
          null,
          identitySource,
          identityVerifiedAt,
        ),
      );

      await this.subjects.insert(
        new LegalSubject(
          rif,
          LegalSubjectKind.JURIDICA,
          null,
          legalName,
          identitySource,
          identityVerifiedAt,
        ),
      );
      await this.companies.insert(
        new CarrierCompany(rif, false, VerificationStatus.PENDING_VERIFICATION, null, null),
      );

      const ownerMemberId = this.ids.newId();
      await this.members.insert(
        new CarrierCompanyMember(
          ownerMemberId,
          rif,
          cedula,
          CompanyRole.COMPANY_OWNER,
          null,
          DriverStatus.AVAILABLE,
          VerificationStatus.PENDING_VERIFICATION,
          true,
        ),
      );

      await this.events.publish(
        [
          new TransportCompanyRegisteredEvent(rif.value),
          new FleetMemberAddedEvent(ownerMemberId, rif.value),
        ],
        rif.value,
      );

      return {
        companyRif: rif.value,
        ownerCedula: cedula.value,
        ownerMemberId,
        identitySource,
      };
    }, rif.value);
  }

  /** Consume el lookupId (GETDEL) antes de la txn; si falta/expira ⇒ MANUAL. */
  private async resolveRifLookup(
    lookupId: string | undefined,
    rif: string,
  ): Promise<RifRegistrySnapshot | null> {
    if (lookupId === undefined || lookupId === '') return null;
    try {
      const snapshot = await this.rifLookup.consume(lookupId);
      // Anti-tampering: el lookup debe corresponder al RIF que se registra.
      return snapshot !== null && snapshot.rif === rif ? snapshot : null;
    } catch {
      return null;
    }
  }
}
