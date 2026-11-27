import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import { BookingMode, BookingStatus, TripModality } from '@shared/domain';
import {
  BalanceRecord,
  BookingRecord,
  EscrowRecord,
  ShipmentRequestRecord,
} from '../domain';

export interface EscrowConfig {
  readonly commissionBps: number;
  readonly advanceBps: number;
  readonly fleetPoolWindowMin: number;
  readonly pickupGeofenceRadiusM: number;
}
export const ESCROW_CONFIG = Symbol('EscrowConfig');

export interface NewShipmentRequest {
  readonly id: string;
  readonly shipperId: string;
  readonly originWkt: string;
  readonly destinationWkt: string;
  readonly requiredBodyType: string;
  readonly weightKg: string;
  readonly volumeM3: string | null;
  readonly pickupWindowStart: Date;
  readonly pickupWindowEnd: Date;
  readonly offeredPriceUsd: string;
  readonly tripModality?: TripModality;
  readonly originAddress?: string | null;
  readonly destinationAddress?: string | null;
  readonly productType?: string | null;
  readonly cargoQuantity?: number | null;
  readonly allowSharedSpace?: boolean;
}

export interface NewBooking {
  readonly id: string;
  readonly tripId: string;
  readonly shipmentRequestId: string;
  readonly carrierCompanyRif: string;
  readonly shipperId: string;
  readonly confirmationMode: BookingMode;
  readonly status: BookingStatus;
  readonly fleetAssignmentDeadlineAt: Date | null;
  readonly confirmedAt: Date | null;
  readonly receiverPinHash: string;
}

export interface NewEscrow {
  readonly id: string;
  readonly bookingId: string;
  readonly shipmentRequestId: string;
  readonly tripId: string;
  readonly carrierCompanyRif: string;
  readonly grossAmountUsd: string;
  readonly commissionBps: number;
  readonly commissionAmountUsd: string;
  readonly advanceBps: number;
  readonly advanceAmountUsd: string;
  readonly netPayoutUsd: string;
}

export interface NewEscrowMovement {
  readonly id: string;
  readonly ledgerId: string;
  readonly movementType: string;
  readonly amountUsd: string;
  readonly balanceAfterUsd: string;
  readonly reference: string | null;
  readonly performedBy: string;
}

export interface BalanceMovementParams {
  readonly id: string;
  readonly companyRif: string;
  readonly movementType: 'ADVANCE' | 'FINAL_PAYOUT' | 'WITHDRAWAL' | 'ADJUSTMENT';
  readonly direction: 'CREDIT' | 'DEBIT';
  readonly amountUsd: string;
  readonly balanceAfterUsd: string;
  readonly initiatedBy: string;
  readonly companyRoleAtTime: string;
  readonly escrowMovementId: string | null;
}

export interface NewDeliveryProof {
  readonly id: string;
  readonly bookingId: string;
  readonly shipmentRequestId: string;
  readonly signedGuideS3Url: string;
  readonly receiverPinHash: string;
  readonly receiverName: string;
  readonly receiverTaxId: string | null;
  readonly deliveredAt: Date;
  readonly podVerifiedAt: Date;
  readonly verifiedBy: string;
}

/** Repositorios con `TxContext`: imposible escribir fuera de transacción. */
export interface IShipmentRequestRepository {
  insert(tx: TxContext, record: NewShipmentRequest): Promise<void>;
  findById(tx: TxContext, id: string): Promise<ShipmentRequestRecord | null>;
  markMatched(tx: TxContext, id: string, tripId: string): Promise<void>;
  markCompleted(tx: TxContext, id: string): Promise<void>;
}
export {
  IShipmentRequestQueryRepository,
  ShipmentRequestView,
} from './ports/shipment-request-query.interface';

export interface IBookingRepository {
  insert(tx: TxContext, record: NewBooking): Promise<void>;
  findById(tx: TxContext, id: string): Promise<BookingRecord | null>;
  findLiveByTrip(tx: TxContext, tripId: string): Promise<BookingRecord | null>;
  markConfirmed(tx: TxContext, id: string, at: Date): Promise<void>;
  cancel(tx: TxContext, id: string, reason: string): Promise<void>;
}

export interface IEscrowRepository {
  insert(tx: TxContext, record: NewEscrow): Promise<void>;
  findByBookingId(tx: TxContext, bookingId: string): Promise<EscrowRecord | null>;
  addMovement(tx: TxContext, movement: NewEscrowMovement): Promise<void>;
  releaseAdvance(tx: TxContext, ledgerId: string, amountUsd: string, at: Date): Promise<void>;
  complete(tx: TxContext, ledgerId: string, finalAmountUsd: string, at: Date): Promise<void>;
}

export interface IBalanceRepository {
  ensure(tx: TxContext, companyRif: string): Promise<void>;
  find(tx: TxContext, companyRif: string): Promise<BalanceRecord | null>;
  credit(tx: TxContext, params: BalanceMovementParams): Promise<void>;
  debit(tx: TxContext, params: BalanceMovementParams): Promise<void>;
}

export interface IDeliveryProofRepository {
  insert(tx: TxContext, record: NewDeliveryProof): Promise<void>;
  existsForBooking(tx: TxContext, bookingId: string): Promise<boolean>;
}
