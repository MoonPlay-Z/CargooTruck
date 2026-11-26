import { StateMachine, TransitionMap } from '../state-machine';
import { TripStatus } from '../value-objects/enums';

/**
 * Tabla canónica de transiciones (11 estados). Se fijó en Fase 0 y se completó
 * en Fase 4 con pausas, contingencias, accidentes y seguridad.
 * Es la ÚNICA autoridad: Fases 2, 3 y 4 comparten el mismo enum.
 */
export const TripEvent = {
  CONFIRM: 'CONFIRM',
  ARRIVE_PICKUP: 'ARRIVE_PICKUP',
  DEPART: 'DEPART',
  ARRIVE_DELIVERY: 'ARRIVE_DELIVERY',
  DELIVER: 'DELIVER',
  PAUSE_ROUTINE: 'PAUSE_ROUTINE',
  PAUSE_INCIDENT: 'PAUSE_INCIDENT',
  RESUME: 'RESUME',
  SECURITY_THREAT: 'SECURITY_THREAT',
  CLEAR_SECURITY: 'CLEAR_SECURITY',
  DISABLE: 'DISABLE',
  RESTORE: 'RESTORE',
  CANCEL: 'CANCEL',
} as const;
export type TripEvent = (typeof TripEvent)[keyof typeof TripEvent];

const S = TripStatus;

export const TRIP_TRANSITIONS: TransitionMap<TripStatus, TripEvent> = {
  [S.AVAILABLE_IDLE]: {
    [TripEvent.CONFIRM]: S.EN_ROUTE_TO_PICKUP,
    [TripEvent.SECURITY_THREAT]: S.SECURITY_ALERT,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.EN_ROUTE_TO_PICKUP]: {
    [TripEvent.ARRIVE_PICKUP]: S.AT_PICKUP_LOADING,
    [TripEvent.PAUSE_ROUTINE]: S.PAUSED_ROUTINE,
    [TripEvent.PAUSE_INCIDENT]: S.PAUSED_INCIDENT,
    [TripEvent.SECURITY_THREAT]: S.SECURITY_ALERT,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.AT_PICKUP_LOADING]: {
    [TripEvent.DEPART]: S.IN_TRANSIT,
    [TripEvent.PAUSE_ROUTINE]: S.PAUSED_ROUTINE,
    [TripEvent.PAUSE_INCIDENT]: S.PAUSED_INCIDENT,
    [TripEvent.SECURITY_THREAT]: S.SECURITY_ALERT,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.IN_TRANSIT]: {
    [TripEvent.PAUSE_ROUTINE]: S.PAUSED_ROUTINE,
    [TripEvent.PAUSE_INCIDENT]: S.PAUSED_INCIDENT,
    [TripEvent.ARRIVE_DELIVERY]: S.AT_DELIVERY_UNLOADING,
    [TripEvent.SECURITY_THREAT]: S.SECURITY_ALERT,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.PAUSED_ROUTINE]: {
    [TripEvent.RESUME]: S.IN_TRANSIT,
    // Reportar otra parada estando ya pausado MANTIENE el estado (bitácora acumula).
    [TripEvent.PAUSE_ROUTINE]: S.PAUSED_ROUTINE,
    [TripEvent.PAUSE_INCIDENT]: S.PAUSED_INCIDENT,
    [TripEvent.SECURITY_THREAT]: S.SECURITY_ALERT,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.PAUSED_INCIDENT]: {
    [TripEvent.RESUME]: S.IN_TRANSIT,
    [TripEvent.PAUSE_ROUTINE]: S.PAUSED_ROUTINE,
    [TripEvent.PAUSE_INCIDENT]: S.PAUSED_INCIDENT,
    [TripEvent.SECURITY_THREAT]: S.SECURITY_ALERT,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.AT_DELIVERY_UNLOADING]: {
    [TripEvent.DELIVER]: S.DELIVERED,
    [TripEvent.PAUSE_ROUTINE]: S.PAUSED_ROUTINE,
    [TripEvent.PAUSE_INCIDENT]: S.PAUSED_INCIDENT,
    [TripEvent.SECURITY_THREAT]: S.SECURITY_ALERT,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.SECURITY_ALERT]: {
    [TripEvent.CLEAR_SECURITY]: S.IN_TRANSIT,
    [TripEvent.SECURITY_THREAT]: S.SECURITY_ALERT,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.OUT_OF_SERVICE]: {
    [TripEvent.RESTORE]: S.AVAILABLE_IDLE,
    [TripEvent.DISABLE]: S.OUT_OF_SERVICE,
    [TripEvent.CANCEL]: S.CANCELLED_BY_INCIDENT,
  },
  [S.DELIVERED]: {},
  [S.CANCELLED_BY_INCIDENT]: {},
};

export const tripStateMachine = new StateMachine<TripStatus, TripEvent>(
  TRIP_TRANSITIONS,
  'TripStateMachine',
);
