import {
  DetectedAnomaly,
  InTransitUnitRow,
} from './records';

export interface AnomalyThresholds {
  readonly slowSpeedKmh: number;
  readonly unjustifiedStopMinutes: number;
  readonly heartbeatLostMinutes: number;
  /** Metros extra sobre max_detour_km para considerar desvío. */
  readonly routeDeviationExtraM: number;
}

/**
 * Detector PURO: no consulta BD ni reloj (recibe `now`).
 * a) Desvío de ruta: distancia al corredor > (max_detour_km*1000)+extra.
 * b) Parada no justificada: < umbral de velocidad de forma sostenida >= 10 min,
 *    sin pausa activa en trip_stop_events y fuera de geocercas seguras.
 * c) Heartbeat perdido: NOW() - last_heartbeat_at > 8 min.
 */
export function detectAnomalies(
  row: InTransitUnitRow,
  thresholds: AnomalyThresholds,
  now: Date,
): DetectedAnomaly[] {
  const found: DetectedAnomaly[] = [];

  if (
    row.currentLocationWkt !== null &&
    row.distanceFromCorridorM !== null &&
    row.distanceFromCorridorM > Number(row.maxDetourKm) * 1000 + thresholds.routeDeviationExtraM
  ) {
    found.push({
      tripId: row.tripId,
      vehiclePlate: row.vehiclePlate,
      type: 'ROUTE_DEVIATION',
      detail: `Desvío ${row.distanceFromCorridorM.toFixed(0)} m del corredor`,
      distanceFromCorridorM: row.distanceFromCorridorM,
      heartbeatLagS: null,
      speedKmh: row.speedKmh,
    });
  }

  const lagS =
    row.lastHeartbeatAt === null
      ? null
      : Math.floor((now.getTime() - row.lastHeartbeatAt.getTime()) / 1000);
  if (lagS === null || lagS > thresholds.heartbeatLostMinutes * 60) {
    found.push({
      tripId: row.tripId,
      vehiclePlate: row.vehiclePlate,
      type: 'HEARTBEAT_LOST',
      detail: lagS === null ? 'Sin heartbeat registrado' : `Heartbeat perdido hace ${lagS} s`,
      distanceFromCorridorM: null,
      heartbeatLagS: lagS,
      speedKmh: null,
    });
  }

  const sustainedSlow =
    row.windowTotal > 0 &&
    row.windowTotal === row.windowSlow &&
    row.slowSince !== null &&
    (now.getTime() - row.slowSince.getTime()) / 60_000 >= thresholds.unjustifiedStopMinutes;
  if (
    sustainedSlow &&
    !row.hasActiveStop &&
    !row.insideSafeGeofence &&
    row.speedKmh !== null &&
    row.speedKmh < thresholds.slowSpeedKmh
  ) {
    found.push({
      tripId: row.tripId,
      vehiclePlate: row.vehiclePlate,
      type: 'UNJUSTIFIED_STOP',
      detail: `Velocidad < ${thresholds.slowSpeedKmh} km/h sin pausa registrada`,
      distanceFromCorridorM: null,
      heartbeatLagS: null,
      speedKmh: row.speedKmh,
    });
  }

  return found;
}
