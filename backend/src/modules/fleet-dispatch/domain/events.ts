import { DomainEvent } from '@shared/domain';

/**
 * Notifica por FCM al chofer saliente y al entrante y actualiza la ficha de
 * seguridad de la industria (Fase 5 registrará los consumidores).
 * En un relevo se conservan intactos el contrato y el Escrow del viaje.
 */
export class FleetUnitAssignedEvent extends DomainEvent {
  constructor(
    tripId: string,
    companyRif: string,
    vehiclePlate: string,
    driverId: string,
    reason: string,
    outgoingDriverId: string | null,
  ) {
    super('TripAssignment', tripId, 'FleetUnitAssigned', {
      tripId,
      companyRif,
      vehiclePlate,
      driverId,
      reason,
      outgoingDriverId,
    });
  }
}
