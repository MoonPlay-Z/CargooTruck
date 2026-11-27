import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import {
  BalanceMovementParams,
  IBalanceRepository,
  IBookingRepository,
  IDeliveryProofRepository,
  IEscrowRepository,
  IShipmentRequestRepository,
  NewBooking,
  NewDeliveryProof,
  NewEscrow,
  NewEscrowMovement,
  NewShipmentRequest,
  IShipmentRequestQueryRepository,
  ShipmentRequestView,
} from '../application/ports';
import {
  BalanceRecord,
  BookingRecord,
  EscrowRecord,
  ShipmentRequestRecord,
} from '../domain';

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

function numberValue(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error('Coordenada inválida en shipment_requests');
  return parsed;
}

const SR_VIEW_SELECT = `
  SELECT sr.id,
         ST_Y(sr.origin_point::geometry) AS origin_lat,
         ST_X(sr.origin_point::geometry) AS origin_lng,
         ST_Y(sr.destination_point::geometry) AS destination_lat,
         ST_X(sr.destination_point::geometry) AS destination_lng,
         sr.required_body_type, sr.weight_kg::text AS weight_kg,
         sr.volume_m3::text AS volume_m3, sr.pickup_window_start, sr.pickup_window_end,
         sr.offered_price_usd::text AS offered_price_usd, sr.status, sr.matched_trip_id,
         sr.trip_modality,
         ls.legal_name AS shipper_name,
         sr.origin_address, sr.destination_address, sr.product_type,
         sr.cargo_quantity, sr.allow_shared_space
    FROM shipment_requests sr
    LEFT JOIN legal_subjects ls ON ls.rif = sr.shipper_id`;

@Injectable()
export class ShipmentRequestQuerySqlRepository implements IShipmentRequestQueryRepository {
  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  public async listOpen(): Promise<readonly ShipmentRequestView[]> {
    const rows = await this.dataSource.query(
      `${SR_VIEW_SELECT} WHERE sr.status = 'OPEN' ORDER BY sr.pickup_window_start LIMIT 100`,
    ) as Row[];
    return rows.map((row) => this.mapView(row));
  }

  public async listSharedOpen(): Promise<readonly ShipmentRequestView[]> {
    const rows = await this.dataSource.query(
      `${SR_VIEW_SELECT} WHERE sr.status = 'OPEN' AND sr.allow_shared_space = true ORDER BY sr.pickup_window_start LIMIT 100`,
    ) as Row[];
    return rows.map((row) => this.mapView(row));
  }

  public async listByShipper(shipperId: string): Promise<readonly ShipmentRequestView[]> {
    const rows = await this.dataSource.query(
      `${SR_VIEW_SELECT} WHERE sr.shipper_id = $1 ORDER BY sr.pickup_window_start LIMIT 100`,
      [shipperId],
    ) as Row[];
    return rows.map((row) => this.mapView(row));
  }

  private mapView(row: Row): ShipmentRequestView {
    return {
      id: str(row.id),
      origin: { lat: numberValue(row.origin_lat), lng: numberValue(row.origin_lng) },
      destination: {
        lat: numberValue(row.destination_lat),
        lng: numberValue(row.destination_lng),
      },
      requiredBodyType: str(row.required_body_type),
      weightKg: str(row.weight_kg),
      volumeM3: nullableStr(row.volume_m3),
      pickupWindowStart: date(row.pickup_window_start),
      pickupWindowEnd: date(row.pickup_window_end),
      offeredPriceUsd: str(row.offered_price_usd),
      status: str(row.status) as ShipmentRequestView['status'],
      matchedTripId: nullableStr(row.matched_trip_id),
      tripModality: (nullableStr(row.trip_modality) ?? 'ONE_WAY') as ShipmentRequestView['tripModality'],
      shipperName: nullableStr(row.shipper_name),
      originAddress: nullableStr(row.origin_address),
      destinationAddress: nullableStr(row.destination_address),
      productType: nullableStr(row.product_type),
      cargoQuantity: row.cargo_quantity === null || row.cargo_quantity === undefined ? null : Number(row.cargo_quantity),
      allowSharedSpace: row.allow_shared_space === true,
    };
  }
}

const SR_SELECT = `
  SELECT id, shipper_id,
         ST_AsEWKT(origin_point::geometry)      AS origin_wkt,
         ST_AsEWKT(destination_point::geometry) AS destination_wkt,
         required_body_type, weight_kg::text AS weight_kg, volume_m3::text AS volume_m3,
         pickup_window_start, pickup_window_end, offered_price_usd::text AS offered_price_usd,
         status, matched_trip_id, trip_modality
    FROM shipment_requests`;

function mapShipment(row: Row): ShipmentRequestRecord {
  return {
    id: str(row.id),
    shipperId: str(row.shipper_id),
    originWkt: str(row.origin_wkt),
    destinationWkt: str(row.destination_wkt),
    requiredBodyType: str(row.required_body_type),
    weightKg: str(row.weight_kg),
    volumeM3: nullableStr(row.volume_m3),
    pickupWindowStart: date(row.pickup_window_start),
    pickupWindowEnd: date(row.pickup_window_end),
    offeredPriceUsd: str(row.offered_price_usd),
    status: str(row.status) as ShipmentRequestRecord['status'],
    matchedTripId: nullableStr(row.matched_trip_id),
    tripModality: (nullableStr(row.trip_modality) ?? 'ONE_WAY') as ShipmentRequestRecord['tripModality'],
  };
}

function mapBooking(row: Row): BookingRecord {
  return {
    id: str(row.id),
    tripId: str(row.trip_id),
    shipmentRequestId: str(row.shipment_request_id),
    carrierCompanyRif: str(row.carrier_company_id),
    shipperId: str(row.shipper_id),
    confirmationMode: str(row.confirmation_mode) as BookingRecord['confirmationMode'],
    status: str(row.status) as BookingRecord['status'],
    fleetAssignmentDeadlineAt: nullableDate(row.fleet_assignment_deadline_at),
    confirmedAt: nullableDate(row.confirmed_at),
    receiverPinHash: str(row.receiver_pin_hash),
  };
}

function mapEscrow(row: Row): EscrowRecord {
  return {
    id: str(row.id),
    bookingId: str(row.booking_id),
    shipmentRequestId: str(row.shipment_request_id),
    tripId: str(row.trip_id),
    carrierCompanyRif: str(row.carrier_company_id),
    grossAmountUsd: str(row.gross_amount_usd),
    commissionBps: Number(row.commission_bps),
    commissionAmountUsd: str(row.commission_amount_usd),
    advanceBps: Number(row.advance_bps),
    advanceAmountUsd: str(row.advance_amount_usd),
    netPayoutUsd: str(row.net_payout_usd),
    releasedAmountUsd: str(row.released_amount_usd),
    status: str(row.status) as EscrowRecord['status'],
  };
}

function mapBalance(row: Row): BalanceRecord {
  return {
    companyRif: str(row.company_rif),
    availableUsd: str(row.available_usd),
    pendingUsd: str(row.pending_usd),
    currency: str(row.currency),
  };
}

/* ── shipment_requests ─────────────────────────────────────────────────────── */
@Injectable()
export class ShipmentRequestSqlRepository implements IShipmentRequestRepository {
  public async insert(tx: TxContext, r: NewShipmentRequest): Promise<void> {
    await tx.query(
      `INSERT INTO shipment_requests
         (id, shipper_id, origin_point, destination_point, required_body_type,
          weight_kg, volume_m3, pickup_window_start, pickup_window_end, offered_price_usd,
          trip_modality, origin_address, destination_address, product_type,
          cargo_quantity, allow_shared_space)
       VALUES ($1, $2, $3::geography, $4::geography, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        r.id, r.shipperId, r.originWkt, r.destinationWkt, r.requiredBodyType,
        r.weightKg, r.volumeM3, r.pickupWindowStart, r.pickupWindowEnd, r.offeredPriceUsd,
        r.tripModality ?? 'ONE_WAY',
        r.originAddress ?? null, r.destinationAddress ?? null, r.productType ?? null,
        r.cargoQuantity ?? null, r.allowSharedSpace ?? false,
      ],
    );
  }

  public async findById(tx: TxContext, id: string): Promise<ShipmentRequestRecord | null> {
    const rows = await tx.query(`${SR_SELECT} WHERE id = $1`, [id]);
    return rows[0] === undefined ? null : mapShipment(rows[0]);
  }

  public async markMatched(tx: TxContext, id: string, tripId: string): Promise<void> {
    await tx.query(
      `UPDATE shipment_requests SET status = 'MATCHED', matched_trip_id = $2 WHERE id = $1`,
      [id, tripId],
    );
  }

  public async markCompleted(tx: TxContext, id: string): Promise<void> {
    await tx.query(`UPDATE shipment_requests SET status = 'COMPLETED' WHERE id = $1`, [id]);
  }
}

/* ── backhaul_bookings ─────────────────────────────────────────────────────── */
@Injectable()
export class BookingSqlRepository implements IBookingRepository {
  public async insert(tx: TxContext, r: NewBooking): Promise<void> {
    await tx.query(
      `INSERT INTO backhaul_bookings
         (id, trip_id, shipment_request_id, carrier_company_id, shipper_id,
          confirmation_mode, status, fleet_assignment_deadline_at, confirmed_at,
          receiver_pin_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        r.id, r.tripId, r.shipmentRequestId, r.carrierCompanyRif, r.shipperId,
        r.confirmationMode, r.status, r.fleetAssignmentDeadlineAt, r.confirmedAt,
        r.receiverPinHash,
      ],
    );
  }

  public async findById(tx: TxContext, id: string): Promise<BookingRecord | null> {
    const rows = await tx.query(`SELECT * FROM backhaul_bookings WHERE id = $1`, [id]);
    return rows[0] === undefined ? null : mapBooking(rows[0]);
  }

  public async findLiveByTrip(tx: TxContext, tripId: string): Promise<BookingRecord | null> {
    const rows = await tx.query(
      `SELECT * FROM backhaul_bookings
        WHERE trip_id = $1 AND status IN ('PENDING_ASSIGNMENT','CONFIRMED')
        ORDER BY created_at LIMIT 1`,
      [tripId],
    );
    return rows[0] === undefined ? null : mapBooking(rows[0]);
  }

  public async markConfirmed(tx: TxContext, id: string, at: Date): Promise<void> {
    await tx.query(
      `UPDATE backhaul_bookings SET status = 'CONFIRMED', confirmed_at = $2 WHERE id = $1`,
      [id, at],
    );
  }

  public async cancel(tx: TxContext, id: string, reason: string): Promise<void> {
    await tx.query(
      `UPDATE backhaul_bookings SET status = 'CANCELLED', cancelled_reason = $2 WHERE id = $1`,
      [id, reason],
    );
  }
}

/* ── escrow_ledger / escrow_movements ──────────────────────────────────────── */
@Injectable()
export class EscrowSqlRepository implements IEscrowRepository {
  public async insert(tx: TxContext, r: NewEscrow): Promise<void> {
    await tx.query(
      `INSERT INTO escrow_ledger
         (id, booking_id, shipment_request_id, trip_id, carrier_company_id,
          gross_amount_usd, commission_bps, commission_amount_usd,
          advance_bps, advance_amount_usd, net_payout_usd)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        r.id, r.bookingId, r.shipmentRequestId, r.tripId, r.carrierCompanyRif,
        r.grossAmountUsd, r.commissionBps, r.commissionAmountUsd,
        r.advanceBps, r.advanceAmountUsd, r.netPayoutUsd,
      ],
    );
  }

  public async findByBookingId(tx: TxContext, bookingId: string): Promise<EscrowRecord | null> {
    const rows = await tx.query(`SELECT * FROM escrow_ledger WHERE booking_id = $1`, [bookingId]);
    return rows[0] === undefined ? null : mapEscrow(rows[0]);
  }

  public async addMovement(tx: TxContext, m: NewEscrowMovement): Promise<void> {
    await tx.query(
      `INSERT INTO escrow_movements
         (id, ledger_id, movement_type, amount_usd, balance_after_usd, reference, performed_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        m.id, m.ledgerId, m.movementType, m.amountUsd, m.balanceAfterUsd,
        m.reference, m.performedBy,
      ],
    );
  }

  public async releaseAdvance(
    tx: TxContext,
    ledgerId: string,
    amountUsd: string,
    _at: Date,
  ): Promise<void> {
    await tx.query(
      `UPDATE escrow_ledger
          SET released_amount_usd = released_amount_usd + $2::numeric,
              status = 'ADVANCE_RELEASED'
        WHERE id = $1`,
      [ledgerId, amountUsd],
    );
  }

  public async complete(
    tx: TxContext,
    ledgerId: string,
    finalAmountUsd: string,
    _at: Date,
  ): Promise<void> {
    await tx.query(
      `UPDATE escrow_ledger
          SET released_amount_usd = released_amount_usd + $2::numeric,
              status = 'RELEASED'
        WHERE id = $1`,
      [ledgerId, finalAmountUsd],
    );
  }
}

/* ── carrier_balances / balance_movements ──────────────────────────────────── */
@Injectable()
export class BalanceSqlRepository implements IBalanceRepository {
  public async ensure(tx: TxContext, companyRif: string): Promise<void> {
    await tx.query(
      `INSERT INTO carrier_balances (company_rif) VALUES ($1)
       ON CONFLICT (company_rif) DO NOTHING`,
      [companyRif],
    );
  }

  public async find(tx: TxContext, companyRif: string): Promise<BalanceRecord | null> {
    const rows = await tx.query(
      `SELECT * FROM carrier_balances WHERE company_rif = $1`,
      [companyRif],
    );
    return rows[0] === undefined ? null : mapBalance(rows[0]);
  }

  private async moveBalance(
    tx: TxContext,
    p: BalanceMovementParams,
    sign: '+' | '-',
  ): Promise<void> {
    await tx.query(
      `UPDATE carrier_balances
          SET available_usd = available_usd ${sign} $2::numeric,
              updated_at = now(), version = version + 1
        WHERE company_rif = $1`,
      [p.companyRif, p.amountUsd],
    );
    await tx.query(
      `INSERT INTO balance_movements
         (id, company_rif, movement_type, direction, amount_usd, balance_after_usd,
          initiated_by, company_role_at_time, escrow_movement_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        p.id, p.companyRif, p.movementType, p.direction, p.amountUsd,
        p.balanceAfterUsd, p.initiatedBy, p.companyRoleAtTime, p.escrowMovementId,
      ],
    );
  }

  public async credit(tx: TxContext, p: BalanceMovementParams): Promise<void> {
    await this.moveBalance(tx, p, '+');
  }

  public async debit(tx: TxContext, p: BalanceMovementParams): Promise<void> {
    await this.moveBalance(tx, p, '-');
  }
}

/* ── delivery_proofs ───────────────────────────────────────────────────────── */
@Injectable()
export class DeliveryProofSqlRepository implements IDeliveryProofRepository {
  public async insert(tx: TxContext, r: NewDeliveryProof): Promise<void> {
    await tx.query(
      `INSERT INTO delivery_proofs
         (id, booking_id, shipment_request_id, signed_guide_s3_url, receiver_pin_hash,
          receiver_name, receiver_tax_id, delivered_at, pod_verified_at, verified_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        r.id, r.bookingId, r.shipmentRequestId, r.signedGuideS3Url,
        r.receiverPinHash, r.receiverName, r.receiverTaxId,
        r.deliveredAt, r.podVerifiedAt, r.verifiedBy,
      ],
    );
  }

  public async existsForBooking(tx: TxContext, bookingId: string): Promise<boolean> {
    const rows = await tx.query(
      `SELECT 1 AS ok FROM delivery_proofs WHERE booking_id = $1`,
      [bookingId],
    );
    return rows.length > 0;
  }
}
