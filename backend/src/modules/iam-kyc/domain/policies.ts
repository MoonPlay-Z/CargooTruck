import { LicenseGrade } from '@shared/domain';

/**
 * Contrato de las 4 reglas del trinomio [Camión + Chofer + Viaje].
 * Se FIJA en Fase 1 para que `fleet-dispatch` (Fase 2) lo implemente sin
 * cambiar firmas. Las reglas son:
 *   1) Pertenencia al mismo companyId y estado VERIFIED en los 4 actores.
 *   2) license_grade >= vehicle.required_license_grade.
 *   3) Sin solapamiento [start_at, adjusted_eta] ni estados bloqueantes.
 *   4) Si vehicle.default_driver_id existe y no se envía driverId → auto-asignar.
 */
export interface TrinomioCandidate {
  readonly companyRif: string;
  readonly vehiclePlate: string;
  readonly trailerPlate: string | null;
  readonly driverMemberId: string | null;
  readonly startAt: Date;
  readonly adjustedEta: Date;
  /** Opcional: Fase 2 toma el grado exigido del VEHÍCULO (fuente autoritativa). */
  readonly requiredLicenseGrade?: LicenseGrade;
}

export interface IFleetEligibilityPolicy {
  assertAssignable(candidate: TrinomioCandidate): Promise<void>;
}

/** Token DI del puerto fijado en Fase 1; lo implementa `fleet-dispatch` en Fase 2. */
export const FLEET_ELIGIBILITY_POLICY = Symbol('IFleetEligibilityPolicy');
