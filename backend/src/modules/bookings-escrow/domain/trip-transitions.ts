import {
  InvalidStateTransitionDomainError,
  TripEvent,
  TripStatus,
  tripStateMachine,
} from '@shared/domain';

/** Avanza el viaje hasta IN_TRANSIT respetando la state machine canónica. */
export function advanceToInTransit(current: TripStatus): TripStatus {
  if (current === TripStatus.IN_TRANSIT) return current;
  if (current === TripStatus.AT_PICKUP_LOADING) {
    return tripStateMachine.transition(current, TripEvent.DEPART);
  }
  if (current === TripStatus.EN_ROUTE_TO_PICKUP) {
    const atPickup = tripStateMachine.transition(current, TripEvent.ARRIVE_PICKUP);
    return tripStateMachine.transition(atPickup, TripEvent.DEPART);
  }
  throw new InvalidStateTransitionDomainError('Trip', current, '→IN_TRANSIT');
}

/** Avanza el viaje hasta DELIVERED respetando la state machine canónica. */
export function advanceToDelivered(current: TripStatus): TripStatus {
  if (current === TripStatus.DELIVERED) return current;
  if (current === TripStatus.AT_DELIVERY_UNLOADING) {
    return tripStateMachine.transition(current, TripEvent.DELIVER);
  }
  if (current === TripStatus.IN_TRANSIT) {
    const atDelivery = tripStateMachine.transition(current, TripEvent.ARRIVE_DELIVERY);
    return tripStateMachine.transition(atDelivery, TripEvent.DELIVER);
  }
  throw new InvalidStateTransitionDomainError('Trip', current, '→DELIVERED');
}
