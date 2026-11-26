import { TripStatus } from '@shared/domain';

export const SecurityLevel = {
  SUSPICIOUS_ACTIVITY: 'SUSPICIOUS_ACTIVITY',
  ROBBERY_ATTEMPT: 'ROBBERY_ATTEMPT',
  ROBBERY_IN_PROGRESS: 'ROBBERY_IN_PROGRESS',
  ATTACK_CRITICAL: 'ATTACK_CRITICAL',
} as const;
export type SecurityLevel = (typeof SecurityLevel)[keyof typeof SecurityLevel];

export interface SecurityRule {
  readonly level: number;
  readonly severity: number;
  /** Estado final del viaje (Nivel 4 pasa por SECURITY_ALERT antes de OUT_OF_SERVICE). */
  readonly targetState: TripStatus;
  readonly intermediateState: TripStatus | null;
  readonly samplingIntervalS: number;
  readonly silentModeSupported: boolean;
  readonly marksRiskZone: boolean;
  readonly alertsNearbyTrucks: boolean;
  readonly requiresSealCheck: boolean;
  readonly releasesBackhaul: boolean;
  /** Congela escrow_ledger en SECURITY_FROZEN. */
  readonly freezesEscrow: boolean;
  readonly blocksCorridor: boolean;
  readonly notifiesControlTower: boolean;
  readonly requiresPhotos: boolean;
}

export const SECURITY_RULES: Readonly<Record<SecurityLevel, SecurityRule>> = {
  [SecurityLevel.SUSPICIOUS_ACTIVITY]: {
    level: 1,
    severity: 1,
    targetState: TripStatus.IN_TRANSIT,
    intermediateState: null,
    samplingIntervalS: 3,
    silentModeSupported: false,
    marksRiskZone: true,
    alertsNearbyTrucks: true,
    requiresSealCheck: false,
    releasesBackhaul: false,
    freezesEscrow: false,
    blocksCorridor: false,
    notifiesControlTower: false,
    requiresPhotos: false,
  },
  [SecurityLevel.ROBBERY_ATTEMPT]: {
    level: 2,
    severity: 2,
    targetState: TripStatus.PAUSED_INCIDENT,
    intermediateState: null,
    samplingIntervalS: 3,
    silentModeSupported: false,
    marksRiskZone: false,
    alertsNearbyTrucks: false,
    requiresSealCheck: true,
    releasesBackhaul: false,
    freezesEscrow: false,
    blocksCorridor: false,
    notifiesControlTower: false,
    requiresPhotos: false,
  },
  [SecurityLevel.ROBBERY_IN_PROGRESS]: {
    level: 3,
    severity: 3,
    targetState: TripStatus.SECURITY_ALERT,
    intermediateState: null,
    samplingIntervalS: 3,
    silentModeSupported: true,
    marksRiskZone: false,
    alertsNearbyTrucks: false,
    requiresSealCheck: false,
    releasesBackhaul: true,
    freezesEscrow: true,
    blocksCorridor: false,
    notifiesControlTower: true,
    requiresPhotos: false,
  },
  [SecurityLevel.ATTACK_CRITICAL]: {
    level: 4,
    severity: 4,
    targetState: TripStatus.OUT_OF_SERVICE,
    intermediateState: TripStatus.SECURITY_ALERT,
    samplingIntervalS: 3,
    silentModeSupported: true,
    marksRiskZone: false,
    alertsNearbyTrucks: false,
    requiresSealCheck: false,
    releasesBackhaul: true,
    freezesEscrow: true,
    blocksCorridor: true,
    notifiesControlTower: true,
    requiresPhotos: true,
  },
};

export const SECURITY_LEVELS: readonly SecurityLevel[] = Object.values(SecurityLevel);

export function ruleFor(level: string): SecurityRule | null {
  return (SECURITY_RULES as Readonly<Record<string, SecurityRule>>)[level] ?? null;
}
