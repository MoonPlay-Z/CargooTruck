import { TxContext } from './transaction-manager.interface';

export interface ChildBackhaulContext {
  readonly tripId: string;
  readonly shipmentRequestId: string | null;
  readonly pickupWindowEnd: Date | null;
  readonly bookingId: string | null;
  readonly escrowLedgerId: string | null;
  readonly operationalMarginMin: number;
}

export interface CompanyFleetContext {
  readonly isFreelanceSolo: boolean;
  /** Unidades verificadas disponibles distintas de la accidentada. */
  readonly spareUnits: number;
}

/**
 * Puerto de coordinación entre `trips` (Fase 4) y `bookings-escrow` (Fase 3).
 * Evita que `trips` escriba directamente en tablas de otro módulo.
 */
export interface IIncidentCoordination {
  findChildBackhaul(tx: TxContext, parentTripId: string): Promise<ChildBackhaulContext | null>;
  findCompanyFleetContext(tx: TxContext, companyRif: string): Promise<CompanyFleetContext>;
  /** Cancela la reserva, devuelve la carga a OPEN, desvincula el contrato y libera el slot. */
  releaseBackhaul(
    tx: TxContext,
    backhaulTripId: string,
    reason: string,
  ): Promise<{ shipmentRequestId: string | null; bookingId: string | null }>;
  /** Congela el Escrow en DISPUTED_FROZEN (G3 / disputa). */
  freezeEscrow(tx: TxContext, bookingId: string, reason: string): Promise<void>;
  /** Congela el Escrow en SECURITY_FROZEN (Fase 5: atraco / ataque armado). */
  freezeEscrowForSecurity(tx: TxContext, bookingId: string, reason: string): Promise<void>;
  /** Recalibra adjusted_eta y return_available_at del BACKHAUL hijo. */
  recalibrateBackhaul(
    tx: TxContext,
    backhaulTripId: string,
    adjustedEta: Date,
    returnAvailableAt: Date,
  ): Promise<void>;
}

export const INCIDENT_COORDINATION = Symbol('IIncidentCoordination');
