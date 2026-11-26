import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import { StopEventRecord } from '../domain';

export interface StopConfig {
  readonly fleetSwapWindowMin: number;
  readonly roadClosureRadiusM: number;
  readonly roadClosureWindowMin: number;
  readonly roadClosureMinReports: number;
}
export const STOP_CONFIG = Symbol('StopConfig');

export interface NewStopEvent {
  readonly id: string;
  readonly tripId: string;
  readonly affectedBackhaulId: string | null;
  readonly vehiclePlate: string;
  readonly driverId: string | null;
  readonly companyRif: string | null;
  readonly category: string;
  readonly code: string;
  readonly severity: number;
  readonly startedAt: Date;
  readonly estimatedDurationMin: number;
  readonly etaDeltaMin: number;
  readonly adjustedEtaBefore: Date;
  readonly adjustedEtaAfter: Date;
  readonly locationWkt: string;
  readonly resultState: string;
  readonly photoS3Urls: readonly string[];
  readonly sealPhotoS3Urls: readonly string[];
  readonly marksDriverRest: boolean;
}

export interface NewRoadClosureReport {
  readonly id: string;
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly reportedBy: string | null;
  readonly locationWkt: string;
  readonly reportedAt: Date;
}

/** Repositorio de la bitácora append-only. El ÚNICO update permitido es cerrar. */
export interface IStopEventRepository {
  insert(tx: TxContext, event: NewStopEvent): Promise<void>;
  findById(tx: TxContext, id: string): Promise<StopEventRecord | null>;
  findActivePauseForTrip(tx: TxContext, tripId: string): Promise<StopEventRecord | null>;
  close(
    tx: TxContext,
    id: string,
    endedAt: Date,
    actualDurationMin: number,
  ): Promise<void>;
  setDriverStatus(tx: TxContext, driverId: string, status: string): Promise<void>;
  insertRoadClosure(tx: TxContext, report: NewRoadClosureReport): Promise<void>;
  /** Cuenta camiones DISTINTOS en el radio durante la ventana (incluye el actual). */
  countNearbyRoadClosures(
    tx: TxContext,
    locationWkt: string,
    radiusM: number,
    windowMin: number,
    referenceAt: Date,
  ): Promise<number>;
}

export const STOP_EVENT_REPOSITORY = Symbol('IStopEventRepository');
