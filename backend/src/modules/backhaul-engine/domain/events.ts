import { DomainEvent } from '@shared/domain';

/** Un BACKHAUL B→A quedó publicado; dispara el matching multi-estado. */
export class BackhaulSlotCreatedEvent extends DomainEvent {
  constructor(backhaulTripId: string, parentTripId: string, companyRif: string) {
    super('Trip', backhaulTripId, 'BackhaulSlotCreated', {
      backhaulTripId,
      parentTripId,
      companyRif,
    });
  }
}

/** Resultado del emparejamiento (para notificaciones a shipper/carrier en Fase 5). */
export class BackhaulMatchesFoundEvent extends DomainEvent {
  constructor(aggregateId: string, count: number, shipmentRequestId: string | null) {
    super('Matching', aggregateId, 'BackhaulMatchesFound', {
      count,
      shipmentRequestId,
    });
  }
}
