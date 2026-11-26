import { TripEvent, TripStatus } from '@shared/domain';

export const StopEventCategory = {
  ROUTINE: 'ROUTINE',
  INCIDENT: 'INCIDENT',
  ACCIDENT: 'ACCIDENT',
  SECURITY: 'SECURITY',
} as const;
export type StopEventCategory = (typeof StopEventCategory)[keyof typeof StopEventCategory];

export const StopEventCode = {
  REFUELING: 'REFUELING',
  MEAL_BREAK: 'MEAL_BREAK',
  MANDATORY_REST: 'MANDATORY_REST',
  CHECKPOINT_INSPECTION: 'CHECKPOINT_INSPECTION',
  MINOR_MECHANICAL: 'MINOR_MECHANICAL',
  ROAD_CLOSURE: 'ROAD_CLOSURE',
  ACCIDENT_G1_MINOR: 'ACCIDENT_G1_MINOR',
  ACCIDENT_G2_MODERATE: 'ACCIDENT_G2_MODERATE',
  ACCIDENT_G3_CRITICAL: 'ACCIDENT_G3_CRITICAL',
  SUSPICIOUS_ACTIVITY: 'SUSPICIOUS_ACTIVITY',
  ROBBERY_ATTEMPT: 'ROBBERY_ATTEMPT',
  ROBBERY_IN_PROGRESS: 'ROBBERY_IN_PROGRESS',
  ATTACK_CRITICAL: 'ATTACK_CRITICAL',
} as const;
export type StopEventCode = (typeof StopEventCode)[keyof typeof StopEventCode];

export interface StopRule {
  readonly category: StopEventCategory;
  readonly event: TripEvent;
  readonly targetState: TripStatus;
  /** Minutos que se suman al adjusted_eta al reportar. */
  readonly defaultEtaDeltaMin: number;
  readonly severity: number;
  readonly requiresPhotos: boolean;
  readonly requiresSealPhotos: boolean;
  /** MANDATORY_REST marca al chofer en MANDATORY_REST. */
  readonly marksDriverRest: boolean;
  /** ROAD_CLOSURE activa alerta si >= 2 camiones en 2 km. */
  readonly triggersRoadClosure: boolean;
  /** G2/G3 liberan el slot BACKHAUL vinculado. */
  readonly releasesBackhaul: boolean;
  /** G3 congela el Escrow en DISPUTED_FROZEN. */
  readonly freezesEscrow: boolean;
  /** G2 exige trasbordo en ruta. */
  readonly requiresCargoRescue: boolean;
  /** G3 emite alerta crítica. */
  readonly criticalAlert: boolean;
}

const base = {
  requiresPhotos: false,
  requiresSealPhotos: false,
  marksDriverRest: false,
  triggersRoadClosure: false,
  releasesBackhaul: false,
  freezesEscrow: false,
  requiresCargoRescue: false,
  criticalAlert: false,
} as const;

export const STOP_RULES: Readonly<Record<StopEventCode, StopRule>> = {
  [StopEventCode.REFUELING]: {
    ...base,
    category: StopEventCategory.ROUTINE,
    event: TripEvent.PAUSE_ROUTINE,
    targetState: TripStatus.PAUSED_ROUTINE,
    defaultEtaDeltaMin: 30,
    severity: 1,
  },
  [StopEventCode.MEAL_BREAK]: {
    ...base,
    category: StopEventCategory.ROUTINE,
    event: TripEvent.PAUSE_ROUTINE,
    targetState: TripStatus.PAUSED_ROUTINE,
    defaultEtaDeltaMin: 50,
    severity: 1,
  },
  [StopEventCode.MANDATORY_REST]: {
    ...base,
    category: StopEventCategory.ROUTINE,
    event: TripEvent.PAUSE_ROUTINE,
    targetState: TripStatus.PAUSED_ROUTINE,
    defaultEtaDeltaMin: 420, // 7 horas
    severity: 1,
    marksDriverRest: true,
  },
  [StopEventCode.CHECKPOINT_INSPECTION]: {
    ...base,
    category: StopEventCategory.ROUTINE,
    event: TripEvent.PAUSE_ROUTINE,
    targetState: TripStatus.PAUSED_ROUTINE,
    defaultEtaDeltaMin: 20,
    severity: 1,
  },
  [StopEventCode.MINOR_MECHANICAL]: {
    ...base,
    category: StopEventCategory.INCIDENT,
    event: TripEvent.PAUSE_INCIDENT,
    targetState: TripStatus.PAUSED_INCIDENT,
    defaultEtaDeltaMin: 0, // lo aporta estimatedDurationMin
    severity: 2,
  },
  [StopEventCode.ROAD_CLOSURE]: {
    ...base,
    category: StopEventCategory.INCIDENT,
    event: TripEvent.PAUSE_INCIDENT,
    targetState: TripStatus.PAUSED_INCIDENT,
    defaultEtaDeltaMin: 0,
    severity: 2,
    triggersRoadClosure: true,
  },
  [StopEventCode.ACCIDENT_G1_MINOR]: {
    ...base,
    category: StopEventCategory.ACCIDENT,
    event: TripEvent.PAUSE_INCIDENT,
    targetState: TripStatus.PAUSED_INCIDENT,
    defaultEtaDeltaMin: 90,
    severity: 2,
    requiresPhotos: true,
    requiresSealPhotos: true,
  },
  [StopEventCode.ACCIDENT_G2_MODERATE]: {
    ...base,
    category: StopEventCategory.ACCIDENT,
    event: TripEvent.DISABLE,
    targetState: TripStatus.OUT_OF_SERVICE,
    defaultEtaDeltaMin: 0,
    severity: 3,
    requiresPhotos: true,
    releasesBackhaul: true,
    requiresCargoRescue: true,
  },
  [StopEventCode.ACCIDENT_G3_CRITICAL]: {
    ...base,
    category: StopEventCategory.ACCIDENT,
    event: TripEvent.DISABLE,
    targetState: TripStatus.OUT_OF_SERVICE,
    defaultEtaDeltaMin: 0,
    severity: 4,
    requiresPhotos: true,
    releasesBackhaul: true,
    freezesEscrow: true,
    criticalAlert: true,
  },
  [StopEventCode.SUSPICIOUS_ACTIVITY]: {
    ...base,
    category: StopEventCategory.SECURITY,
    event: TripEvent.SECURITY_THREAT,
    targetState: TripStatus.SECURITY_ALERT,
    defaultEtaDeltaMin: 0,
    severity: 1,
  },
  [StopEventCode.ROBBERY_ATTEMPT]: {
    ...base,
    category: StopEventCategory.SECURITY,
    event: TripEvent.SECURITY_THREAT,
    targetState: TripStatus.SECURITY_ALERT,
    defaultEtaDeltaMin: 0,
    severity: 2,
  },
  [StopEventCode.ROBBERY_IN_PROGRESS]: {
    ...base,
    category: StopEventCategory.SECURITY,
    event: TripEvent.SECURITY_THREAT,
    targetState: TripStatus.SECURITY_ALERT,
    defaultEtaDeltaMin: 0,
    severity: 3,
    releasesBackhaul: true,
    freezesEscrow: true,
  },
  [StopEventCode.ATTACK_CRITICAL]: {
    ...base,
    category: StopEventCategory.SECURITY,
    event: TripEvent.SECURITY_THREAT,
    targetState: TripStatus.SECURITY_ALERT,
    defaultEtaDeltaMin: 0,
    severity: 4,
    releasesBackhaul: true,
    freezesEscrow: true,
    criticalAlert: true,
  },
};

export const STOP_EVENT_CODES: readonly StopEventCode[] = Object.values(StopEventCode);

export function ruleFor(code: string): StopRule | null {
  return (STOP_RULES as Readonly<Record<string, StopRule>>)[code] ?? null;
}
