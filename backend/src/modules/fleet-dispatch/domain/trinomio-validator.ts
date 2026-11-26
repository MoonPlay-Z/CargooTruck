import {
  CompanyMismatchDomainError,
  EntityNotFoundError,
  InvalidLicenseGradeDomainError,
  licenseGradeAtLeast,
  TimeWindow,
  UnverifiedActorDomainError,
} from '@shared/domain';
import { TrinomioCandidate } from '@modules/iam-kyc/domain';
import { DriverRequiredError, FleetScheduleConflictError, FleetUnitUnavailableError } from './errors';
import {
  BLOCKING_DRIVER_STATES,
  BLOCKING_VEHICLE_STATES,
  TrinomioFacts,
  VehicleFact,
} from './trinomio-facts';

/** Regla 4: si no se envía driverId, se pre-asigna el chofer titular del vehículo. */
export function resolveDriverId(
  candidate: TrinomioCandidate,
  vehicle: VehicleFact | null,
): string {
  if (candidate.driverMemberId !== null && candidate.driverMemberId !== '') {
    return candidate.driverMemberId;
  }
  if (vehicle?.defaultDriverId !== null && vehicle?.defaultDriverId !== undefined) {
    return vehicle.defaultDriverId;
  }
  throw new DriverRequiredError();
}

/**
 * Validador PURO de las 4 reglas del trinomio [Camión + Chofer + Viaje].
 * No toca BD ni NestJS: recibe `TrinomioFacts` ya cargados dentro de la
 * transacción con FOR UPDATE. Unit-testable sin mocks de infraestructura.
 */
export class TrinomioValidator {
  public static validate(candidate: TrinomioCandidate, facts: TrinomioFacts): void {
    TrinomioValidator.checkTenantAndVerification(candidate, facts);
    TrinomioValidator.checkLicenseGrade(facts);
    TrinomioValidator.checkAvailability(candidate, facts);
  }

  private static checkTenantAndVerification(
    candidate: TrinomioCandidate,
    facts: TrinomioFacts,
  ): void {
    if (!facts.companyVerified) throw new UnverifiedActorDomainError('Empresa');
    if (facts.companyRif !== candidate.companyRif) {
      throw new CompanyMismatchDomainError('Empresa');
    }

    const vehicle = facts.vehicle;
    if (vehicle === null) throw new EntityNotFoundError('Vehicle');
    if (vehicle.companyRif !== candidate.companyRif) {
      throw new CompanyMismatchDomainError('Vehículo');
    }
    if (vehicle.verificationStatus !== 'VERIFIED') {
      throw new UnverifiedActorDomainError('Vehículo');
    }

    if (candidate.trailerPlate !== null) {
      const trailer = facts.trailer;
      if (trailer === null) throw new EntityNotFoundError('Trailer');
      if (trailer.companyRif !== candidate.companyRif) {
        throw new CompanyMismatchDomainError('Remolque');
      }
      if (trailer.verificationStatus !== 'VERIFIED') {
        throw new UnverifiedActorDomainError('Remolque');
      }
    }

    const driver = facts.driver;
    if (driver === null) throw new EntityNotFoundError('CarrierCompanyMember');
    if (driver.companyRif !== candidate.companyRif) {
      throw new CompanyMismatchDomainError('Chofer');
    }
    if (driver.verificationStatus !== 'VERIFIED') {
      throw new UnverifiedActorDomainError('Chofer');
    }
  }

  private static checkLicenseGrade(facts: TrinomioFacts): void {
    const driver = facts.driver;
    const vehicle = facts.vehicle;
    if (driver === null || vehicle === null) return; // ya validado arriba
    if (
      driver.licenseGrade === null ||
      !licenseGradeAtLeast(driver.licenseGrade, vehicle.requiredLicenseGrade)
    ) {
      throw new InvalidLicenseGradeDomainError(
        driver.licenseGrade ?? 'SIN_LICENCIA',
        vehicle.requiredLicenseGrade,
      );
    }
  }

  private static checkAvailability(
    candidate: TrinomioCandidate,
    facts: TrinomioFacts,
  ): void {
    const driver = facts.driver;
    const vehicle = facts.vehicle;
    if (driver !== null && BLOCKING_DRIVER_STATES.includes(driver.driverStatus)) {
      throw new FleetUnitUnavailableError('Chofer', driver.driverStatus);
    }
    if (vehicle !== null && BLOCKING_VEHICLE_STATES.includes(vehicle.operationalStatus)) {
      throw new FleetUnitUnavailableError('Vehículo', vehicle.operationalStatus);
    }

    const requested = new TimeWindow(candidate.startAt, candidate.adjustedEta);
    for (const active of facts.activeWindows) {
      if (requested.overlaps(active.window)) {
        throw new FleetScheduleConflictError(active.tripId);
      }
    }
  }
}
