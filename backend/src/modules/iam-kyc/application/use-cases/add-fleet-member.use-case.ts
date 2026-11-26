import { Inject, Injectable } from '@nestjs/common';
import { requireCompanyRole, requireTenant, ActorContext } from '@shared/application/actor-context';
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
  IDENTITY_LOOKUP,
  IIdentityLookupPort,
  LegalIdentitySnapshot,
} from '@shared/application/ports/identity-lookup.interface';
import {
  Cedula,
  CompanyRole,
  DomainEventBus,
  DriverStatus,
  EntityNotFoundError,
  GlobalRole,
  IdentitySource,
  InvalidLicenseGradeDomainError,
  Rif,
  VerificationStatus,
} from '@shared/domain';
import {
  CarrierCompanyMember,
  FleetMemberAddedEvent,
  ICarrierCompanyMemberRepository,
  ICarrierCompanyRepository,
  IUserRepository,
  User,
} from '../../domain';
import { AddFleetMemberDto } from '../dto';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  USER_REPOSITORY,
} from '../tokens';

export interface AddFleetMemberInput {
  readonly dto: AddFleetMemberDto;
  readonly actor: ActorContext;
}

export interface AddFleetMemberResult {
  readonly memberId: string;
  readonly companyRif: string;
  readonly cedula: string;
}

/** Alta de miembros. Sólo COMPANY_OWNER y FLEET_DISPATCHER pueden hacerlo. */
@Injectable()
export class AddFleetMemberUseCase implements UseCase<AddFleetMemberInput, AddFleetMemberResult> {
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(PASSWORD_HASHER) private readonly hasher: IPasswordHasher,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(IDENTITY_LOOKUP) private readonly identityLookup: IIdentityLookupPort,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(CARRIER_COMPANY_REPOSITORY) private readonly companies: ICarrierCompanyRepository,
    @Inject(CARRIER_COMPANY_MEMBER_REPOSITORY) private readonly members: ICarrierCompanyMemberRepository,
  ) {}

  public async execute(input: AddFleetMemberInput): Promise<AddFleetMemberResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
    ]);
    const companyRif = Rif.create(requireTenant(input.actor));
    const cedula = Cedula.create(input.dto.cedula);
    const passwordHash = await this.hasher.hash(input.dto.password);

    // FASE 1: fuera de la transacción. Nunca HTTP dentro de runInTransaction().
    const identity: LegalIdentitySnapshot | null =
      input.dto.lookupId === undefined
        ? null
        : await this.identityLookup.consume(input.dto.lookupId).catch(() => null);
    const identitySource: IdentitySource = identity?.source ?? 'MANUAL';
    const identityVerifiedAt =
      identity?.verifiedAt === null || identity?.verifiedAt === undefined
        ? null
        : new Date(identity.verifiedAt);

    if (
      input.dto.companyRole === CompanyRole.COMPANY_DRIVER &&
      input.dto.licenseGrade === undefined
    ) {
      throw new InvalidLicenseGradeDomainError('SIN_LICENCIA', input.dto.companyRole);
    }

    return this.transactions.runInTransaction(async () => {
      const company = await this.companies.findByRif(companyRif.value);
      if (company === null) throw new EntityNotFoundError('CarrierCompany');

      const existing = await this.users.findByCedula(cedula.value);
      if (existing === null) {
        await this.users.insert(
          new User(
            cedula,
            input.dto.email,
            input.dto.phone ?? null,
            passwordHash,
            GlobalRole.CARRIER_MEMBER,
            true,
            identity?.fullName ?? null,
            identitySource,
            identityVerifiedAt,
          ),
        );
      }

      const memberId = this.ids.newId();
      await this.members.insert(
        new CarrierCompanyMember(
          memberId,
          companyRif,
          cedula,
          input.dto.companyRole,
          input.dto.licenseGrade ?? null,
          DriverStatus.AVAILABLE,
          VerificationStatus.PENDING_VERIFICATION,
          true,
        ),
      );

      await this.events.publish(
        [new FleetMemberAddedEvent(memberId, companyRif.value)],
        companyRif.value,
      );

      return { memberId, companyRif: companyRif.value, cedula: cedula.value };
    }, companyRif.value);
  }
}
