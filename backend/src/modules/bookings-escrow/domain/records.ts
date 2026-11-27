import {
  BookingMode,
  BookingStatus,
  EscrowStatus,
  ShipmentRequestStatus,
  TripModality,
} from '@shared/domain';

/** Registros planos ya normalizados (la capa de dominio no conoce columnas SQL). */
export interface ShipmentRequestRecord {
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
  readonly status: ShipmentRequestStatus;
  readonly matchedTripId: string | null;
  readonly tripModality?: TripModality;
}

export interface BookingRecord {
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

export interface EscrowRecord {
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
  readonly releasedAmountUsd: string;
  readonly status: EscrowStatus;
}

export interface BalanceRecord {
  readonly companyRif: string;
  readonly availableUsd: string;
  readonly pendingUsd: string;
  readonly currency: string;
}
