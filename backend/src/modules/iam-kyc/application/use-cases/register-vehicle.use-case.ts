import { Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireCompanyRole, requireTenant } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import { DOMAIN_EVENT_BUS } from '@shared/application/ports/ports';
import {
  CompanyMismatchDomainError,
  CompanyRole,
  DomainEventBus,
  EntityNotFoundError,
  InvalidLicenseGradeDomainError,
  licenseGradeAtLeast,
  Plate,
  Rif,
  VehicleOperationalStatus,
  VerificationStatus,
} from '@shared/domain';
import {
  ICarrierCompanyRepository,
  ICarrierCompanyMemberRepository,
  ITrailerRepository,
  IVehicleRepository,
  Trailer,
  Vehicle,
  VehicleRegisteredEvent,
} from '../../domain';
import { RegisterVehicleDto } from '../dto';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  TRAILER_REPOSITORY,
  VEHICLE_REPOSITORY,
} from '../tokens';

export interface RegisterVehicleInput {
  readonly dto: RegisterVehicleDto;
  readonly actor: ActorContext;
}

export interface RegisterVehicleResult {
  readonly plate: string;
  readonly trailerPlate: string | null;
  readonly defaultDriverId: string | null;
}

/** Registro de unidad con vinculación opcional de chofer titular. */
@Injectable()
export class RegisterVehicleUseCase implements UseCase<RegisterVehicleInput, RegisterVehicleResult> {
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(CARRIER_COMPANY_REPOSITORY) private readonly companies: ICarrierCompanyRepository,
    @Inject(CARRIER_COMPANY_MEMBER_REPOSITORY) private readonly members: ICarrierCompanyMemberRepository,
    @Inject(VEHICLE_REPOSITORY) private readonly vehicles: IVehicleRepository,
    @Inject(TRAILER_REPOSITORY) private readonly trailers: ITrailerRepository,
  ) {}

  public async execute(input: RegisterVehicleInput): Promise<RegisterVehicleResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
    ]);
    const companyRif = Rif.create(requireTenant(input.actor));
    const plate = Plate.create(input.dto.plate);

    return this.transactions.runInTransaction(async () => {
      const company = await this.companies.findByRif(companyRif.value);
      if (company === null) throw new EntityNotFoundError('CarrierCompany');

      let defaultDriverId: string | null = null;
      if (input.dto.defaultDriverId !== undefined) {
        const member = await this.members.findById(input.dto.defaultDriverId);
        if (member === null) throw new EntityNotFoundError('CarrierCompanyMember');
        if (member.companyRif.value !== companyRif.value) {
          throw new CompanyMismatchDomainError('Conductor titular');
        }
        if (
          member.licenseGrade === null ||
          !licenseGradeAtLeast(member.licenseGrade, input.dto.requiredLicenseGrade)
        ) {
          throw new InvalidLicenseGradeDomainError(
            member.licenseGrade ?? 'SIN_LICENCIA',
            input.dto.requiredLicenseGrade,
          );
        }
        defaultDriverId = member.id;
      }

      const vehicle = new Vehicle(
        plate,
        companyRif,
        input.dto.bodyType,
        input.dto.maxWeightKg,
        input.dto.maxVolumeM3,
        input.dto.requiredLicenseGrade,
        defaultDriverId,
        input.dto.isTractor ?? input.dto.bodyType === 'CHUTO',
        VerificationStatus.PENDING_VERIFICATION,
        VehicleOperationalStatus.AVAILABLE_IDLE,
      );
      await this.vehicles.insert(vehicle);

      let trailerPlate: string | null = null;
      if (input.dto.trailer !== undefined) {
        const trailer = new Trailer(
          Plate.create(input.dto.trailer.plate),
          companyRif,
          input.dto.trailer.bodyType,
          input.dto.trailer.maxWeightKg,
          VerificationStatus.PENDING_VERIFICATION,
        );
        await this.trailers.insert(trailer);
        trailerPlate = trailer.plate.value;
      }

      await this.events.publish(
        [new VehicleRegisteredEvent(plate.value, companyRif.value)],
        companyRif.value,
      );

      return { plate: plate.value, trailerPlate, defaultDriverId };
    }, companyRif.value);
  }
}
