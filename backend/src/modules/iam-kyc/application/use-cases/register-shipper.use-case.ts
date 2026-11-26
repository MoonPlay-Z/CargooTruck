import { Inject, Injectable } from '@nestjs/common';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  DOMAIN_EVENT_BUS,
  IPasswordHasher,
  PASSWORD_HASHER,
} from '@shared/application/ports/ports';
import { UseCase } from '@shared/application/use-case';
import {
  Cedula,
  DomainEventBus,
  DuplicateBusinessKeyError,
  GlobalRole,
  hasValidRifCheckDigit,
  InvalidRifCheckDigitDomainError,
  LegalSubjectKind,
  Rif,
  VerificationStatus,
} from '@shared/domain';
import {
  IShipperProfileRepository,
  ILegalSubjectRepository,
  IUserRepository,
  LegalSubject,
  ShipperProfile,
  ShipperRegisteredEvent,
  User,
} from '../../domain';
import { RegisterShipperDto } from '../dto';
import { LEGAL_SUBJECT_REPOSITORY, SHIPPER_PROFILE_REPOSITORY, USER_REPOSITORY } from '../tokens';

export interface RegisterShipperInput {
  readonly dto: RegisterShipperDto;
}

export interface RegisterShipperResult {
  readonly shipperRif: string;
  readonly userCedula: string;
}

@Injectable()
export class RegisterShipperUseCase implements UseCase<RegisterShipperInput, RegisterShipperResult> {
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(PASSWORD_HASHER) private readonly passwords: IPasswordHasher,
    @Inject(LEGAL_SUBJECT_REPOSITORY) private readonly subjects: ILegalSubjectRepository,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(SHIPPER_PROFILE_REPOSITORY) private readonly shippers: IShipperProfileRepository,
  ) {}

  public async execute(input: RegisterShipperInput): Promise<RegisterShipperResult> {
    const rif = Rif.create(input.dto.rif);
    if (!hasValidRifCheckDigit(rif.value)) throw new InvalidRifCheckDigitDomainError();
    const cedula = Cedula.create(input.dto.ownerCedula);
    const passwordHash = await this.passwords.hash(input.dto.password);

    return this.transactions.runInTransaction(async () => {
      if ((await this.subjects.findByRif(rif.value)) !== null) {
        throw new DuplicateBusinessKeyError('LegalSubject');
      }
      if (
        (await this.users.findByCedula(cedula.value)) !== null ||
        (await this.users.findByEmail(input.dto.email)) !== null
      ) {
        throw new DuplicateBusinessKeyError('User');
      }

      await this.subjects.insert(
        new LegalSubject(rif, LegalSubjectKind.JURIDICA, null, input.dto.legalName),
      );
      await this.users.insert(
        new User(
          cedula,
          input.dto.email,
          input.dto.phone ?? null,
          passwordHash,
          GlobalRole.SHIPPER,
          true,
        ),
      );
      await this.shippers.insert(
        new ShipperProfile(rif, cedula, VerificationStatus.PENDING_VERIFICATION),
      );
      await this.events.publish([new ShipperRegisteredEvent(rif.value)], rif.value);

      return { shipperRif: rif.value, userCedula: cedula.value };
    }, rif.value);
  }
}
