import { DomainEvent } from '@shared/domain';

/** Fase 2: al guardar un ONE_WAY se solicita el retorno vía Outbox. */
export class GenerateBackhaulSlotRequestedEvent extends DomainEvent {
  constructor(tripId: string, companyRif: string) {
    super('Trip', tripId, 'GenerateBackhaulSlotRequested', { tripId, companyRif });
  }
}

export class TripStopReportedEvent extends DomainEvent {
  constructor(tripId: string, stopEventId: string, code: string, category: string, resultState: string) {
    super('Trip', tripId, 'TripStopReported', {
      tripId,
      stopEventId,
      code,
      category,
      resultState,
    });
  }
}

/** Sugerencia de relevo preventivo al FLEET_DISPATCHER (empresa con más unidades). */
export class FleetSwapSuggestedEvent extends DomainEvent {
  constructor(
    tripId: string,
    companyRif: string,
    backhaulTripId: string,
    windowMinutes: number,
    adjustedEta: string,
    pickupWindowEnd: string,
  ) {
    super('Trip', tripId, 'FleetSwapSuggested', {
      tripId,
      companyRif,
      backhaulTripId,
      windowMinutes,
      adjustedEta,
      pickupWindowEnd,
    });
  }
}

/** Freelancer o sin relevo a tiempo: avisar a la industria para reprogramar. */
export class ShipperReprogramSuggestedEvent extends DomainEvent {
  constructor(
    tripId: string,
    shipmentRequestId: string | null,
    reason: string,
    adjustedEta: string,
    pickupWindowEnd: string | null,
  ) {
    super('Trip', tripId, 'ShipperReprogramSuggested', {
      tripId,
      shipmentRequestId,
      reason,
      adjustedEta,
      pickupWindowEnd,
    });
  }
}

/** G2: trasbordo en ruta en la coordenada GPS del evento. */
export class CargoRescueRequiredEvent extends DomainEvent {
  constructor(
    tripId: string,
    backhaulTripId: string | null,
    lat: number,
    lng: number,
    code: string,
  ) {
    super('Trip', tripId, 'CargoRescueRequired', {
      tripId,
      backhaulTripId,
      lat,
      lng,
      code,
    });
  }
}

/** G3: alerta crítica + Escrow congelado. */
export class CriticalAccidentAlertEvent extends DomainEvent {
  constructor(
    tripId: string,
    backhaulTripId: string | null,
    escrowLedgerId: string | null,
    code: string,
  ) {
    super('Trip', tripId, 'CriticalAccidentAlert', {
      tripId,
      backhaulTripId,
      escrowLedgerId,
      code,
    });
  }
}

export class BackhaulReleasedEvent extends DomainEvent {
  constructor(backhaulTripId: string, shipmentRequestId: string | null, reason: string) {
    super('Trip', backhaulTripId, 'BackhaulReleased', {
      backhaulTripId,
      shipmentRequestId,
      reason,
    });
  }
}

export class RoadClosureAlertEvent extends DomainEvent {
  constructor(tripId: string, lat: number, lng: number, reportCount: number) {
    super('Trip', tripId, 'RoadClosureAlert', { tripId, lat, lng, reportCount });
  }
}

export class TripResumedEvent extends DomainEvent {
  constructor(
    tripId: string,
    stopEventId: string,
    realDurationMin: number,
    finalAdjustedEta: string,
  ) {
    super('Trip', tripId, 'TripResumed', {
      tripId,
      stopEventId,
      realDurationMin,
      finalAdjustedEta,
    });
  }
}
