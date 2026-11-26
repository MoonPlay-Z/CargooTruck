import { TimeWindow, VehicleOperationalStatus, VerificationStatus, DriverStatus, LicenseGrade } from '@shared/domain';

/** Hechos ya cargados de BD. El validador de dominio es PURO y no consulta nada. */
export interface VehicleFact {
  readonly plate: string;
  readonly companyRif: string;
  readonly verificationStatus: VerificationStatus;
  readonly operationalStatus: VehicleOperationalStatus;
  readonly requiredLicenseGrade: LicenseGrade;
  readonly defaultDriverId: string | null;
}

export interface TrailerFact {
  readonly plate: string;
  readonly companyRif: string;
  readonly verificationStatus: VerificationStatus;
  readonly operationalStatus: VehicleOperationalStatus;
}

export interface DriverFact {
  readonly id: string;
  readonly companyRif: string;
  readonly licenseGrade: LicenseGrade | null;
  readonly driverStatus: DriverStatus;
  readonly verificationStatus: VerificationStatus;
}

export interface ActiveAssignmentWindow {
  readonly tripId: string;
  readonly window: TimeWindow;
}

export interface TrinomioFacts {
  readonly companyRif: string;
  readonly companyVerified: boolean;
  readonly vehicle: VehicleFact | null;
  readonly trailer: TrailerFact | null;
  readonly driver: DriverFact | null;
  /** Ventanas de otros viajes activos que usan la misma unidad o el mismo chofer. */
  readonly activeWindows: readonly ActiveAssignmentWindow[];
}

export const BLOCKING_DRIVER_STATES: readonly DriverStatus[] = [
  'MANDATORY_REST',
  'OUT_OF_SERVICE',
  'INACTIVE',
];
export const BLOCKING_VEHICLE_STATES: readonly VehicleOperationalStatus[] = [
  'OUT_OF_SERVICE',
  'MAINTENANCE',
];
