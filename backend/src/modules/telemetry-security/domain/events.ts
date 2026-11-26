import { DomainEvent } from '@shared/domain';

export class SecurityThreatReportedEvent extends DomainEvent {
  constructor(tripId: string, level: string, severity: number, silentMode: boolean) {
    super('Trip', tripId, 'SecurityThreatReported', {
      tripId,
      level,
      severity,
      silentMode,
    });
  }
}

/** Orden a la app móvil: subir muestreo GPS de 30 s a 3 s. */
export class SamplingRateChangedEvent extends DomainEvent {
  constructor(tripId: string, vehiclePlate: string, intervalSeconds: number) {
    super('Vehicle', vehiclePlate, 'SamplingRateChanged', {
      tripId,
      vehiclePlate,
      intervalSeconds,
    });
  }
}

export class RiskZoneMarkedEvent extends DomainEvent {
  constructor(tripId: string, lat: number, lng: number, radiusM: number) {
    super('Trip', tripId, 'RiskZoneMarked', { tripId, lat, lng, radiusM });
  }
}

/** Nivel 3/4: FCM + WS a Torre de Control, OWNER/DISPATCHER e Industria. */
export class CriticalSecurityAlertEvent extends DomainEvent {
  constructor(
    tripId: string,
    level: string,
    lat: number,
    lng: number,
    companyRif: string,
    silentMode: boolean,
  ) {
    super('Trip', tripId, 'CriticalSecurityAlert', {
      tripId,
      level,
      lat,
      lng,
      companyRif,
      silentMode,
    });
  }
}

export class CorridorBlockedEvent extends DomainEvent {
  constructor(tripId: string, lat: number, lng: number, radiusM: number) {
    super('Trip', tripId, 'CorridorBlocked', { tripId, lat, lng, radiusM });
  }
}

export class AutoAnomalyDetectedEvent extends DomainEvent {
  constructor(
    tripId: string,
    vehiclePlate: string,
    anomalyType: string,
    detail: string,
  ) {
    super('Trip', tripId, 'AutoAnomalyDetected', {
      tripId,
      vehiclePlate,
      anomalyType,
      detail,
    });
  }
}
