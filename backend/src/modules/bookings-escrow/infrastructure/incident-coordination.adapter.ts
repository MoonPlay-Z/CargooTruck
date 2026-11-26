import { Injectable } from '@nestjs/common';
import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import {
  ChildBackhaulContext,
  CompanyFleetContext,
  IIncidentCoordination,
} from '@shared/application/ports/incident-coordination.interface';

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

/**
 * Coordinación Fase 3 ↔ Fase 4. Mantiene `trips` sin escribir directamente
 * en tablas de booking/escrow (regla de capas del modular monolith).
 */
@Injectable()
export class IncidentCoordinationAdapter implements IIncidentCoordination {
  public async findChildBackhaul(
    tx: TxContext,
    parentTripId: string,
  ): Promise<ChildBackhaulContext | null> {
    const rows = await tx.query(
      `SELECT t.id AS trip_id, t.shipment_request_id, t.operational_margin_min,
              sr.pickup_window_end, bb.id AS booking_id, el.id AS escrow_ledger_id
         FROM trips t
         LEFT JOIN shipment_requests sr ON sr.id = t.shipment_request_id
         LEFT JOIN backhaul_bookings bb
                ON bb.trip_id = t.id AND bb.status IN ('PENDING_ASSIGNMENT','CONFIRMED')
         LEFT JOIN escrow_ledger el ON el.booking_id = bb.id
        WHERE t.parent_trip_id = $1 AND t.trip_type = 'BACKHAUL'
        LIMIT 1`,
      [parentTripId],
    );
    const row = rows[0];
    if (row === undefined) return null;
    return {
      tripId: str(row.trip_id),
      shipmentRequestId: nullableStr(row.shipment_request_id),
      pickupWindowEnd: nullableDate(row.pickup_window_end),
      bookingId: nullableStr(row.booking_id),
      escrowLedgerId: nullableStr(row.escrow_ledger_id),
      operationalMarginMin: num(row.operational_margin_min),
    };
  }

  public async findCompanyFleetContext(
    tx: TxContext,
    companyRif: string,
  ): Promise<CompanyFleetContext> {
    const company = await tx.query(
      `SELECT is_freelance_solo FROM carrier_companies WHERE rif = $1`,
      [companyRif],
    );
    const units = await tx.query(
      `SELECT count(*)::int AS n
         FROM vehicles
        WHERE company_id = $1
          AND verification_status = 'VERIFIED'
          AND operational_status = 'AVAILABLE_IDLE'`,
      [companyRif],
    );
    return {
      isFreelanceSolo: company[0]?.is_freelance_solo === true,
      spareUnits: units[0] === undefined ? 0 : num(units[0].n),
    };
  }

  public async releaseBackhaul(
    tx: TxContext,
    backhaulTripId: string,
    reason: string,
  ): Promise<{ shipmentRequestId: string | null; bookingId: string | null }> {
    const bookings = await tx.query(
      `SELECT id, shipment_request_id FROM backhaul_bookings
        WHERE trip_id = $1 AND status IN ('PENDING_ASSIGNMENT','CONFIRMED')`,
      [backhaulTripId],
    );
    const booking = bookings[0];
    let bookingId: string | null = null;
    let shipmentRequestId: string | null = null;

    if (booking !== undefined) {
      bookingId = str(booking.id);
      shipmentRequestId = nullableStr(booking.shipment_request_id);
      await tx.query(
        `UPDATE backhaul_bookings SET status = 'CANCELLED', cancelled_reason = $2 WHERE id = $1`,
        [bookingId, reason],
      );
    }
    if (shipmentRequestId !== null) {
      // La carga vuelve a OPEN para poder reasignarse a otro corredor.
      await tx.query(
        `UPDATE shipment_requests
            SET status = 'OPEN', matched_trip_id = NULL
          WHERE id = $1`,
        [shipmentRequestId],
      );
    }
    // Liberación ADMINISTRATIVA del slot (no es una transición normal de la
    // state machine): el retorno queda disponible para reasignación.
    await tx.query(
      `UPDATE trips SET shipment_request_id = NULL, status = 'AVAILABLE_IDLE' WHERE id = $1`,
      [backhaulTripId],
    );
    return { shipmentRequestId, bookingId };
  }

  public async freezeEscrow(
    tx: TxContext,
    bookingId: string,
    reason: string,
  ): Promise<void> {
    await tx.query(
      `UPDATE escrow_ledger
          SET status = 'DISPUTED_FROZEN', frozen_reason = $2, frozen_at = now()
        WHERE booking_id = $1`,
      [bookingId, reason],
    );
    await tx.query(
      `INSERT INTO escrow_movements
         (id, ledger_id, movement_type, amount_usd, balance_after_usd, reference, performed_by)
       SELECT gen_random_uuid(), id, 'FREEZE', 0, 0, $2, NULL
         FROM escrow_ledger WHERE booking_id = $1`,
      [bookingId, reason],
    );
  }

  public async freezeEscrowForSecurity(
    tx: TxContext,
    bookingId: string,
    reason: string,
  ): Promise<void> {
    await tx.query(
      `UPDATE escrow_ledger
          SET status = 'SECURITY_FROZEN', frozen_reason = $2, frozen_at = now()
        WHERE booking_id = $1`,
      [bookingId, reason],
    );
    await tx.query(
      `INSERT INTO escrow_movements
         (id, ledger_id, movement_type, amount_usd, balance_after_usd, reference, performed_by)
       SELECT gen_random_uuid(), id, 'FREEZE', 0, 0, $2, NULL
         FROM escrow_ledger WHERE booking_id = $1`,
      [bookingId, reason],
    );
  }

  public async recalibrateBackhaul(
    tx: TxContext,
    backhaulTripId: string,
    adjustedEta: Date,
    returnAvailableAt: Date,
  ): Promise<void> {
    await tx.query(
      `UPDATE trips SET adjusted_eta = $2, return_available_at = $3 WHERE id = $1`,
      [backhaulTripId, adjustedEta, returnAvailableAt],
    );
  }
}
