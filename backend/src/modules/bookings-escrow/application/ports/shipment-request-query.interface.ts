import { ShipmentRequestStatus, TripModality } from '@shared/domain';

export interface ShipmentRequestView {
  readonly id: string;
  readonly origin: { readonly lat: number; readonly lng: number };
  readonly destination: { readonly lat: number; readonly lng: number };
  readonly requiredBodyType: string;
  readonly weightKg: string;
  readonly volumeM3: string | null;
  readonly pickupWindowStart: Date;
  readonly pickupWindowEnd: Date;
  readonly offeredPriceUsd: string;
  readonly status: ShipmentRequestStatus;
  readonly matchedTripId: string | null;
  readonly tripModality: TripModality;
  readonly shipperName?: string | null;
  readonly originAddress?: string | null;
  readonly destinationAddress?: string | null;
  readonly productType?: string | null;
  readonly cargoQuantity?: number | null;
  readonly allowSharedSpace?: boolean;
}

export interface IShipmentRequestQueryRepository {
  listOpen(): Promise<readonly ShipmentRequestView[]>;
  listByShipper(shipperId: string): Promise<readonly ShipmentRequestView[]>;
  listSharedOpen(): Promise<readonly ShipmentRequestView[]>;
}
