import { StateMachine, TripEvent, TripStatus, TRIP_TRANSITIONS } from '@shared/domain';

/** Máquina de estados FORMAL del viaje (Fase 4), delegando en la tabla canónica. */
export class TripStateMachine extends StateMachine<TripStatus, TripEvent> {
  constructor() {
    super(TRIP_TRANSITIONS, 'TripStateMachine');
  }
}

export const TRIP_STATE_MACHINE = Symbol('TripStateMachine');
