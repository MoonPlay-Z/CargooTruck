import { Injectable } from '@nestjs/common';
import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  IStopEventRepository,
  NewRoadClosureReport,
  NewStopEvent,
} from '../application/stop-ports';
import { ruleFor, StopEventRecord } from '../domain';

type Row = Record<string, unknown>;

function str(value: unknown): string {
  return String(value);
}
function nullableStr(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
function date(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}
function nullableDate(value: unknown): Date | null {
  return value === null || value === undefined ? null : date(value);
}
function num(value: unknown): number {
  return Number(value);
}

function mapStop(row: Row): StopEventRecord {
  const code = str(row.code);
  return {
    id: str(row.id),
    tripId: str(row.trip_id),
    affectedBackhaulId: nullableStr(row.affected_backhaul_id),
    vehiclePlate: str(row.vehicle_plate),
    driverId: nullableStr(row.driver_id),
    companyRif: nullableStr(row.company_rif),
    category: str(row.category),
    code,
    severity: num(row.severity),
    startedAt: date(row.started_at),
    endedAt: nullableDate(row.ended_at),
    estimatedDurationMin: num(row.estimated_duration_min),
    actualDurationMin: row.actual_duration_min === null ? null : num(row.actual_duration_min),
    etaDeltaMin: num(row.eta_delta_min),
    adjustedEtaBefore: nullableDate(row.adjusted_eta_before),
    adjustedEtaAfter: nullableDate(row.adjusted_eta_after),
    resultState: str(row.result_state),
    marksDriverRest: ruleFor(code)?.marksDriverRest ?? false,
  };
}

@Injectable()
export class StopEventRepository implements IStopEventRepository {
  public async insert(tx: TxContext, e: NewStopEvent): Promise<void> {
    await tx.query(
      `INSERT INTO trip_stop_events
         (id, trip_id, affected_backhaul_id, vehicle_plate, driver_id, company_rif,
          category, code, severity, started_at, estimated_duration_min, eta_delta_min,
          adjusted_eta_before, adjusted_eta_after, location, result_state,
          photo_s3_urls, seal_photo_s3_urls, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::geography,$16,$17,$18,$19::jsonb)`,
      [
        e.id,
        e.tripId,
        e.affectedBackhaulId,
        e.vehiclePlate,
        e.driverId,
        e.companyRif,
        e.category,
        e.code,
        e.severity,
        e.startedAt,
        e.estimatedDurationMin,
        e.etaDeltaMin,
        e.adjustedEtaBefore,
        e.adjustedEtaAfter,
        e.locationWkt,
        e.resultState,
        [...e.photoS3Urls],
        [...e.sealPhotoS3Urls],
        JSON.stringify({ marksDriverRest: e.marksDriverRest }),
      ],
    );
  }

  public async findById(tx: TxContext, id: string): Promise<StopEventRecord | null> {
    const rows = await tx.query(`SELECT * FROM trip_stop_events WHERE id = $1`, [id]);
    return rows[0] === undefined ? null : mapStop(rows[0]);
  }

  public async findActivePauseForTrip(
    tx: TxContext,
    tripId: string,
  ): Promise<StopEventRecord | null> {
    const rows = await tx.query(
      `SELECT * FROM trip_stop_events
        WHERE trip_id = $1 AND ended_at IS NULL
        ORDER BY started_at DESC LIMIT 1`,
      [tripId],
    );
    return rows[0] === undefined ? null : mapStop(rows[0]);
  }

  public async close(
    tx: TxContext,
    id: string,
    endedAt: Date,
    actualDurationMin: number,
  ): Promise<void> {
    await tx.query(
      `UPDATE trip_stop_events SET ended_at = $2, actual_duration_min = $3 WHERE id = $1`,
      [id, endedAt, actualDurationMin],
    );
  }

  public async setDriverStatus(
    tx: TxContext,
    driverId: string,
    status: string,
  ): Promise<void> {
    await tx.query(
      `UPDATE carrier_company_members SET driver_status = $2 WHERE id = $1`,
      [driverId, status],
    );
  }

  public async insertRoadClosure(tx: TxContext, r: NewRoadClosureReport): Promise<void> {
    await tx.query(
      `INSERT INTO road_closure_reports
         (id, trip_id, vehicle_plate, reported_by, location, reported_at)
       VALUES ($1,$2,$3,$4,$5::geography,$6)`,
      [r.id, r.tripId, r.vehiclePlate, r.reportedBy, r.locationWkt, r.reportedAt],
    );
  }

  public async countNearbyRoadClosures(
    tx: TxContext,
    locationWkt: string,
    radiusM: number,
    windowMin: number,
    referenceAt: Date,
  ): Promise<number> {
    // `referenceAt` (reloj inyectable) en vez de now(): determinista en tests.
    const rows = await tx.query(
      `SELECT count(DISTINCT vehicle_plate)::int AS n
         FROM road_closure_reports
        WHERE reported_at > $4::timestamptz - ($3::int * INTERVAL '1 minute')
          AND ST_DWithin(location, $1::geography, $2)`,
      [locationWkt, radiusM, windowMin, referenceAt],
    );
    return rows[0] === undefined ? 0 : num(rows[0].n);
  }
}
