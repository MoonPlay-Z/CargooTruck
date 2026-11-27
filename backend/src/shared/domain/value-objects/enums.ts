/**
 * Vocabulario canónico compartido por las 5 fases.
 * Se define aquí en Fase 0 para que Fases 2–4 no tengan que refactorizar.
 * Usar `Object.values(X)` con `@IsIn()` en los DTOs.
 */

export const GlobalRole = {
  SHIPPER: 'SHIPPER',
  CARRIER_MEMBER: 'CARRIER_MEMBER',
  ADMIN: 'ADMIN',
} as const;
export type GlobalRole = (typeof GlobalRole)[keyof typeof GlobalRole];

export const CompanyRole = {
  COMPANY_OWNER: 'COMPANY_OWNER',
  FLEET_DISPATCHER: 'FLEET_DISPATCHER',
  COMPANY_DRIVER: 'COMPANY_DRIVER',
} as const;
export type CompanyRole = (typeof CompanyRole)[keyof typeof CompanyRole];

export const DriverStatus = {
  AVAILABLE: 'AVAILABLE',
  ON_TRIP: 'ON_TRIP',
  MANDATORY_REST: 'MANDATORY_REST',
  OUT_OF_SERVICE: 'OUT_OF_SERVICE',
  INACTIVE: 'INACTIVE',
} as const;
export type DriverStatus = (typeof DriverStatus)[keyof typeof DriverStatus];

export const VehicleBodyType = {
  CAVA: 'CAVA',
  PLATAFORMA: 'PLATAFORMA',
  GRANELERO: 'GRANELERO',
  CHUTO: 'CHUTO',
  '350': '350',
  NPR: 'NPR',
  GANDOLA: 'GANDOLA',
} as const;
export type VehicleBodyType = (typeof VehicleBodyType)[keyof typeof VehicleBodyType];

export const TrailerBodyType = {
  CAVA: 'CAVA',
  PLATAFORMA: 'PLATAFORMA',
  GRANELERO: 'GRANELERO',
  GANDOLA: 'GANDOLA',
} as const;
export type TrailerBodyType = (typeof TrailerBodyType)[keyof typeof TrailerBodyType];

export const VehicleOperationalStatus = {
  AVAILABLE_IDLE: 'AVAILABLE_IDLE',
  ASSIGNED: 'ASSIGNED',
  IN_TRANSIT: 'IN_TRANSIT',
  OUT_OF_SERVICE: 'OUT_OF_SERVICE',
  MAINTENANCE: 'MAINTENANCE',
} as const;
export type VehicleOperationalStatus =
  (typeof VehicleOperationalStatus)[keyof typeof VehicleOperationalStatus];

export const VerificationStatus = {
  PENDING_VERIFICATION: 'PENDING_VERIFICATION',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
} as const;
export type VerificationStatus = (typeof VerificationStatus)[keyof typeof VerificationStatus];

export const LegalSubjectKind = {
  NATURAL: 'NATURAL',
  JURIDICA: 'JURIDICA',
} as const;
export type LegalSubjectKind = (typeof LegalSubjectKind)[keyof typeof LegalSubjectKind];

export const DocumentType = {
  RIF: 'RIF',
  DRIVER_LICENSE: 'DRIVER_LICENSE',
  MEDICAL_CERT: 'MEDICAL_CERT',
  RCV: 'RCV',
  CARGO_POLICY: 'CARGO_POLICY',
  VEHICLE_TITLE: 'VEHICLE_TITLE',
  TRAILER_TITLE: 'TRAILER_TITLE',
} as const;
export type DocumentType = (typeof DocumentType)[keyof typeof DocumentType];

export const DocumentAuditStatus = {
  PENDING_REVIEW: 'PENDING_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type DocumentAuditStatus = (typeof DocumentAuditStatus)[keyof typeof DocumentAuditStatus];

export const LicenseGrade = {
  '3ER_GRADO': '3ER_GRADO',
  '4TO_GRADO': '4TO_GRADO',
  '5TO_GRADO': '5TO_GRADO',
  TITULO_SUPERIOR: 'TITULO_SUPERIOR',
} as const;
export type LicenseGrade = (typeof LicenseGrade)[keyof typeof LicenseGrade];

/** Orden espejo de la tabla `license_grades.rank` (para no duplicar la regla en SQL y TS). */
export const LICENSE_GRADE_RANK: Readonly<Record<LicenseGrade, number>> = {
  '3ER_GRADO': 1,
  '4TO_GRADO': 2,
  '5TO_GRADO': 3,
  TITULO_SUPERIOR: 4,
};

export function licenseGradeAtLeast(have: LicenseGrade, required: LicenseGrade): boolean {
  return LICENSE_GRADE_RANK[have] >= LICENSE_GRADE_RANK[required];
}

/** ENUM ÚNICO de estados de viaje (decisión de arquitectura). */
export const TripStatus = {
  AVAILABLE_IDLE: 'AVAILABLE_IDLE',
  EN_ROUTE_TO_PICKUP: 'EN_ROUTE_TO_PICKUP',
  AT_PICKUP_LOADING: 'AT_PICKUP_LOADING',
  IN_TRANSIT: 'IN_TRANSIT',
  PAUSED_ROUTINE: 'PAUSED_ROUTINE',
  PAUSED_INCIDENT: 'PAUSED_INCIDENT',
  AT_DELIVERY_UNLOADING: 'AT_DELIVERY_UNLOADING',
  SECURITY_ALERT: 'SECURITY_ALERT',
  OUT_OF_SERVICE: 'OUT_OF_SERVICE',
  DELIVERED: 'DELIVERED',
  CANCELLED_BY_INCIDENT: 'CANCELLED_BY_INCIDENT',
} as const;
export type TripStatus = (typeof TripStatus)[keyof typeof TripStatus];

/** Aliases de las Fases 2–3 → enum canónico. */
export const TRIP_STATUS_ALIASES: Readonly<Record<string, TripStatus>> = {
  AVAILABLE: TripStatus.AVAILABLE_IDLE,
  CONFIRMED: TripStatus.EN_ROUTE_TO_PICKUP,
};

export function canonicalTripStatus(raw: string): TripStatus {
  const alias = TRIP_STATUS_ALIASES[raw];
  if (alias !== undefined) return alias;
  if ((Object.values(TripStatus) as string[]).includes(raw)) return raw as TripStatus;
  throw new Error(`Estado de viaje desconocido: ${raw}`);
}

export const TripType = { ONE_WAY: 'ONE_WAY', BACKHAUL: 'BACKHAUL' } as const;
export type TripType = (typeof TripType)[keyof typeof TripType];

export const AssignmentReason = {
  INITIAL_DISPATCH: 'INITIAL_DISPATCH',
  DEFAULT_DRIVER_AUTO: 'DEFAULT_DRIVER_AUTO',
  FLEET_SWAP_MECHANICAL: 'FLEET_SWAP_MECHANICAL',
  DRIVER_SHIFT_ROTATION: 'DRIVER_SHIFT_ROTATION',
} as const;
export type AssignmentReason = (typeof AssignmentReason)[keyof typeof AssignmentReason];

export const ShipmentRequestStatus = {
  OPEN: 'OPEN',
  MATCHED: 'MATCHED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type ShipmentRequestStatus =
  (typeof ShipmentRequestStatus)[keyof typeof ShipmentRequestStatus];

export const BookingMode = { UNIT_ASSIGNED: 'UNIT_ASSIGNED', FLEET_POOL: 'FLEET_POOL' } as const;
export type BookingMode = (typeof BookingMode)[keyof typeof BookingMode];

export const BookingStatus = {
  PENDING_ASSIGNMENT: 'PENDING_ASSIGNMENT',
  CONFIRMED: 'CONFIRMED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

export const EscrowStatus = {
  HELD: 'HELD',
  ADVANCE_RELEASED: 'ADVANCE_RELEASED',
  DISPUTED_FROZEN: 'DISPUTED_FROZEN',
  SECURITY_FROZEN: 'SECURITY_FROZEN',
  RELEASED: 'RELEASED',
  REFUNDED: 'REFUNDED',
} as const;
export type EscrowStatus = (typeof EscrowStatus)[keyof typeof EscrowStatus];

export const StopEventCategory = {
  ROUTINE: 'ROUTINE',
  INCIDENT: 'INCIDENT',
  ACCIDENT: 'ACCIDENT',
  SECURITY: 'SECURITY',
} as const;
export type StopEventCategory = (typeof StopEventCategory)[keyof typeof StopEventCategory];

export const AnomalyType = {
  ROUTE_DEVIATION: 'ROUTE_DEVIATION',
  UNJUSTIFIED_STOP: 'UNJUSTIFIED_STOP',
  HEARTBEAT_LOST: 'HEARTBEAT_LOST',
  AUTO_ANOMALY_DETECTED: 'AUTO_ANOMALY_DETECTED',
} as const;
export type AnomalyType = (typeof AnomalyType)[keyof typeof AnomalyType];

export const TripModality = {
  ONE_WAY: 'ONE_WAY',
  ROUND_TRIP: 'ROUND_TRIP',
} as const;
export type TripModality = (typeof TripModality)[keyof typeof TripModality];

export const DriverOperationalPhase = {
  BUSCANDO_CARGA: 'BUSCANDO_CARGA',
  EN_RUTA_IDA: 'EN_RUTA_IDA',
  DISPONIBLE_RETORNO: 'DISPONIBLE_RETORNO',
  EN_RUTA_RETORNO: 'EN_RUTA_RETORNO',
} as const;
export type DriverOperationalPhase =
  (typeof DriverOperationalPhase)[keyof typeof DriverOperationalPhase];
