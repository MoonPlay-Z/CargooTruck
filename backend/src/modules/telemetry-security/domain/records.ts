import { AnomalyType } from '@shared/domain';

export interface AnomalyRecord {
  readonly id: string;
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly anomalyType: AnomalyType;
  readonly detectedAt: Date;
  readonly distanceFromCorridorM: number | null;
  readonly heartbeatLagS: number | null;
  readonly speedKmh: number | null;
}

export interface SafeGeofenceRecord {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly centerWkt: string;
  readonly radiusM: number;
}

/** Fila de escaneo del worker de anomalías. */
export interface InTransitUnitRow {
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly companyRif: string;
  readonly corridorWkt: string;
  readonly maxDetourKm: string;
  readonly currentLocationWkt: string | null;
  readonly lastHeartbeatAt: Date | null;
  readonly speedKmh: number | null;
  readonly slowSince: Date | null;
  /** Lecturas en la ventana de observación y cuántas están por debajo del umbral. */
  readonly windowTotal: number;
  readonly windowSlow: number;
  readonly hasActiveStop: boolean;
  readonly insideSafeGeofence: boolean;
  readonly distanceFromCorridorM: number | null;
}

export interface DetectedAnomaly {
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly type: AnomalyType;
  readonly detail: string;
  readonly distanceFromCorridorM: number | null;
  readonly heartbeatLagS: number | null;
  readonly speedKmh: number | null;
}
