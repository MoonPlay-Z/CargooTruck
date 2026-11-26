import { TripStatus, TripType } from '@shared/domain';
import { TripRecord } from '@shared/application/ports/trip-operations.interface';
import {
  detectAnomalies,
  InTransitUnitRow,
  SecurityLevel,
  SECURITY_RULES,
} from '@modules/telemetry-security/domain';
import { TelemetryConfig } from '@modules/telemetry-security/application/ports';

const CONFIG: TelemetryConfig = {
  defaultSamplingIntervalS: 30,
  highFrequencySamplingS: 3,
  heartbeatLostMinutes: 8,
  unjustifiedStopMinutes: 10,
  slowSpeedKmh: 3,
  routeDeviationExtraM: 2000,
  anomalyIntervalMs: 60_000,
  anomalyLookbackMinutes: 30,
  riskZoneRadiusM: 2000,
  corridorBlockRadiusM: 2000,
};

const NOW = new Date('2026-01-01T10:00:00Z');

const TRIP: TripRecord = {
  id: 'trip-1',
  carrierCompanyRif: 'J123456789',
  vehiclePlate: 'ABC123',
  trailerPlate: null,
  driverId: 'driver-1',
  parentTripId: null,
  shipmentRequestId: null,
  tripType: TripType.ONE_WAY,
  originWkt: 'SRID=4326;POINT(-66.9 10.5)',
  destinationWkt: 'SRID=4326;POINT(-68.0 10.0)',
  corridorWkt: 'SRID=4326;LINESTRING(-66.9 10.5,-68.0 10.0)',
  maxDetourKm: '35.00',
  status: TripStatus.IN_TRANSIT,
  startAt: new Date('2026-01-01T08:00:00Z'),
  originalEta: new Date('2026-01-01T14:00:00Z'),
  adjustedEta: new Date('2026-01-01T14:00:00Z'),
  returnAvailableAt: null,
  operationalMarginMin: 120,
  createdAt: NOW,
  updatedAt: NOW,
  version: 0,
};

function baseRow(overrides: Partial<InTransitUnitRow> = {}): InTransitUnitRow {
  return {
    tripId: 'trip-1',
    vehiclePlate: 'ABC123',
    companyRif: 'J123456789',
    corridorWkt: TRIP.corridorWkt,
    maxDetourKm: '35.00',
    currentLocationWkt: 'SRID=4326;POINT(-67.0 10.4)',
    lastHeartbeatAt: new Date('2026-01-01T09:59:00Z'),
    speedKmh: 60,
    slowSince: null,
    windowTotal: 10,
    windowSlow: 0,
    hasActiveStop: false,
    insideSafeGeofence: false,
    distanceFromCorridorM: 100,
    ...overrides,
  };
}

describe('Reglas de seguridad por niveles', () => {
  it('Nivel 1 mantiene IN_TRANSIT y sube muestreo a 3 s', () => {
    const r = SECURITY_RULES[SecurityLevel.SUSPICIOUS_ACTIVITY];
    expect(r.targetState).toBe(TripStatus.IN_TRANSIT);
    expect(r.samplingIntervalS).toBe(3);
    expect(r.marksRiskZone).toBe(true);
    expect(r.alertsNearbyTrucks).toBe(true);
  });

  it('Nivel 2 pasa a PAUSED_INCIDENT y exige verificación de precintos', () => {
    const r = SECURITY_RULES[SecurityLevel.ROBBERY_ATTEMPT];
    expect(r.targetState).toBe(TripStatus.PAUSED_INCIDENT);
    expect(r.requiresSealCheck).toBe(true);
  });

  it('Nivel 3 admite silentMode, libera retorno y congela Escrow', () => {
    const r = SECURITY_RULES[SecurityLevel.ROBBERY_IN_PROGRESS];
    expect(r.silentModeSupported).toBe(true);
    expect(r.targetState).toBe(TripStatus.SECURITY_ALERT);
    expect(r.releasesBackhaul).toBe(true);
    expect(r.freezesEscrow).toBe(true);
  });

  it('Nivel 4 pasa por SECURITY_ALERT → OUT_OF_SERVICE y bloquea corredor', () => {
    const r = SECURITY_RULES[SecurityLevel.ATTACK_CRITICAL];
    expect(r.intermediateState).toBe(TripStatus.SECURITY_ALERT);
    expect(r.targetState).toBe(TripStatus.OUT_OF_SERVICE);
    expect(r.blocksCorridor).toBe(true);
    expect(r.severity).toBe(4);
  });
});

describe('detectAnomalies (puro)', () => {
  it('sin anomalías en condiciones normales', () => {
    expect(detectAnomalies(baseRow(), CONFIG, NOW)).toEqual([]);
  });

  it('a) desvío de ruta: > max_detour_km*1000 + 2000', () => {
    const found = detectAnomalies(
      baseRow({ distanceFromCorridorM: 37_001 }),
      CONFIG,
      NOW,
    );
    expect(found.map((a) => a.type)).toContain('ROUTE_DEVIATION');
    expect(found[0]?.distanceFromCorridorM).toBe(37_001);
  });

  it('a) exactamente en el límite NO es desvío', () => {
    expect(
      detectAnomalies(baseRow({ distanceFromCorridorM: 37_000 }), CONFIG, NOW),
    ).toEqual([]);
  });

  it('c) heartbeat perdido > 8 min', () => {
    const found = detectAnomalies(
      baseRow({ lastHeartbeatAt: new Date('2026-01-01T09:50:00Z') }),
      CONFIG,
      NOW,
    );
    expect(found.map((a) => a.type)).toContain('HEARTBEAT_LOST');
  });

  it('c) sin heartbeat jamás registrado', () => {
    const found = detectAnomalies(baseRow({ lastHeartbeatAt: null }), CONFIG, NOW);
    expect(found.map((a) => a.type)).toContain('HEARTBEAT_LOST');
  });

  it('b) parada no justificada sostenida >= 10 min', () => {
    const found = detectAnomalies(
      baseRow({
        speedKmh: 1,
        windowTotal: 20,
        windowSlow: 20,
        slowSince: new Date('2026-01-01T09:45:00Z'),
      }),
      CONFIG,
      NOW,
    );
    expect(found.map((a) => a.type)).toContain('UNJUSTIFIED_STOP');
  });

  it('b) NO hay parada si hay pausa activa en trip_stop_events', () => {
    expect(
      detectAnomalies(
        baseRow({ speedKmh: 1, windowTotal: 20, windowSlow: 20, slowSince: new Date('2026-01-01T09:45:00Z'), hasActiveStop: true }),
        CONFIG,
        NOW,
      ),
    ).toEqual([]);
  });

  it('b) NO hay parada dentro de geocerca segura', () => {
    expect(
      detectAnomalies(
        baseRow({ speedKmh: 1, windowTotal: 20, windowSlow: 20, slowSince: new Date('2026-01-01T09:45:00Z'), insideSafeGeofence: true }),
        CONFIG,
        NOW,
      ),
    ).toEqual([]);
  });

  it('b) NO hay parada si la velocidad vuelve a subir en la ventana', () => {
    expect(
      detectAnomalies(
        baseRow({ speedKmh: 1, windowTotal: 20, windowSlow: 19, slowSince: new Date('2026-01-01T09:45:00Z') }),
        CONFIG,
        NOW,
      ),
    ).toEqual([]);
  });
});
