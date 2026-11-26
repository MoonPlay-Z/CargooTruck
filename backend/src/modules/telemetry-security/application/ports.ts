import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  DetectedAnomaly,
  InTransitUnitRow,
  TelemetryReading,
} from '../domain';

export interface TelemetryConfig {
  readonly defaultSamplingIntervalS: number;
  readonly highFrequencySamplingS: number;
  readonly heartbeatLostMinutes: number;
  readonly unjustifiedStopMinutes: number;
  readonly slowSpeedKmh: number;
  readonly routeDeviationExtraM: number;
  readonly anomalyIntervalMs: number;
  readonly anomalyLookbackMinutes: number;
  readonly riskZoneRadiusM: number;
  readonly corridorBlockRadiusM: number;
}
export const TELEMETRY_CONFIG = Symbol('TelemetryConfig');

export interface NewAnomalyRecord {
  readonly id: string;
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly anomalyType: string;
  readonly detectedAt: Date;
  readonly locationWkt: string | null;
  readonly distanceFromCorridorM: number | null;
  readonly heartbeatLagS: number | null;
  readonly speedKmh: number | null;
}

export interface ITelemetryRepository {
  /** Valida que driverId sea el de la asignación ACTIVA en trip_assignments. */
  assertActiveAssignment(
    tx: TxContext,
    tripId: string,
    vehiclePlate: string,
    driverId: string,
  ): Promise<boolean>;
  updateVehicleHeartbeat(
    tx: TxContext,
    vehiclePlate: string,
    locationWkt: string,
    at: Date,
  ): Promise<void>;
  insertLog(tx: TxContext, reading: TelemetryReading, recordedAt: Date): Promise<void>;
  findCompanyRif(tx: TxContext, vehiclePlate: string): Promise<string | null>;
}

export interface SecurityEventRecord {
  readonly id: string;
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly companyRif: string;
  readonly code: string;
  readonly severity: number;
  readonly silentMode: boolean;
  readonly startedAt: Date;
  readonly locationWkt: string;
  readonly resultState: string;
  readonly photoS3Urls: readonly string[];
  readonly sealPhotoS3Urls: readonly string[];
}

export interface ISecurityRepository {
  insertSecurityEvent(tx: TxContext, record: SecurityEventRecord): Promise<void>;
  insertRiskZone(
    tx: TxContext,
    id: string,
    tripId: string,
    locationWkt: string,
    radiusM: number,
    severity: number,
    reason: string,
    at: Date,
  ): Promise<void>;
  insertCorridorBlock(
    tx: TxContext,
    id: string,
    tripId: string,
    locationWkt: string,
    radiusM: number,
    reason: string,
    at: Date,
  ): Promise<void>;
  /** Empresas con viajes IN_TRANSIT cerca del punto (para alertar camiones). */
  findNearbyCompanies(
    tx: TxContext,
    locationWkt: string,
    radiusM: number,
  ): Promise<readonly string[]>;
}

export interface IAnomalyRepository {
  listInTransitUnits(
    tx: TxContext,
    lookbackMinutes: number,
    slowSpeedKmh: number,
  ): Promise<readonly InTransitUnitRow[]>;
  hasUnresolved(tx: TxContext, tripId: string, type: string, since: Date): Promise<boolean>;
  insert(tx: TxContext, record: NewAnomalyRecord): Promise<void>;
}

/** Salas WS aisladas por permisos + FCM. Nunca emite al chofer en modo silencioso. */
export interface IRealtimeEmitter {
  emitToTrip(tripId: string, event: string, payload: Readonly<Record<string, unknown>>): Promise<void>;
  emitToCompany(
    companyRif: string,
    event: string,
    payload: Readonly<Record<string, unknown>>,
  ): Promise<void>;
  emitToControlTower(event: string, payload: Readonly<Record<string, unknown>>): Promise<void>;
  notifyRoles(
    companyRif: string,
    roles: readonly string[],
    title: string,
    body: string,
  ): Promise<void>;
  notifyShipper(tripId: string, title: string, body: string): Promise<void>;
}

export const TELEMETRY_REPOSITORY = Symbol('ITelemetryRepository');
export const SECURITY_REPOSITORY = Symbol('ISecurityRepository');
export const ANOMALY_REPOSITORY = Symbol('IAnomalyRepository');
export const REALTIME_EMITTER = Symbol('IRealtimeEmitter');
export const ANOMALY_SCAN_LOCK = 'telemetry:anomaly-scan-lock';
export const ANOMALY_SCAN_LOCK_TTL_S = 55;

export type { DetectedAnomaly };
