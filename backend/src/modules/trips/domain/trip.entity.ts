import {
  AggregateRoot,
  EntityTimestamps,
  GeoPoint,
  newTimestamps,
  TripStatus,
  TripType,
} from '@shared/domain';

export interface TripSnapshot {
  readonly id: string;
  readonly carrierCompanyRif: string;
  readonly vehiclePlate: string | null;
  readonly trailerPlate: string | null;
  readonly driverId: string | null;
  readonly parentTripId: string | null;
  readonly shipmentRequestId: string | null;
  readonly tripType: TripType;
  readonly origin: GeoPoint;
  readonly destination: GeoPoint;
  readonly corridorWkt: string;
  readonly maxDetourKm: string;
  readonly status: TripStatus;
  readonly startAt: Date;
  readonly originalEta: Date;
  readonly adjustedEta: Date;
  readonly returnAvailableAt: Date | null;
  readonly operationalMarginMin: number;
}

/** Entidad pura de viaje. El corredor se guarda como WKT SRID 4326. */
export class Trip extends AggregateRoot {
  constructor(
    public readonly id: string,
    public readonly carrierCompanyRif: string,
    public readonly vehiclePlate: string | null,
    public readonly trailerPlate: string | null,
    public readonly driverId: string | null,
    public readonly parentTripId: string | null,
    public readonly shipmentRequestId: string | null,
    public readonly tripType: TripType,
    public readonly origin: GeoPoint,
    public readonly destination: GeoPoint,
    public readonly corridorWkt: string,
    public readonly maxDetourKm: string,
    public readonly status: TripStatus,
    public readonly startAt: Date,
    public readonly originalEta: Date,
    public readonly adjustedEta: Date,
    public readonly returnAvailableAt: Date | null,
    public readonly operationalMarginMin: number,
    timestamps: EntityTimestamps = newTimestamps(),
  ) {
    super(id, timestamps.createdAt, timestamps.updatedAt, timestamps.version);
  }

  public toSnapshot(): TripSnapshot {
    return {
      id: this.id,
      carrierCompanyRif: this.carrierCompanyRif,
      vehiclePlate: this.vehiclePlate,
      trailerPlate: this.trailerPlate,
      driverId: this.driverId,
      parentTripId: this.parentTripId,
      shipmentRequestId: this.shipmentRequestId,
      tripType: this.tripType,
      origin: this.origin,
      destination: this.destination,
      corridorWkt: this.corridorWkt,
      maxDetourKm: this.maxDetourKm,
      status: this.status,
      startAt: this.startAt,
      originalEta: this.originalEta,
      adjustedEta: this.adjustedEta,
      returnAvailableAt: this.returnAvailableAt,
      operationalMarginMin: this.operationalMarginMin,
    };
  }

  public static fromSnapshot(s: TripSnapshot): Trip {
    return new Trip(
      s.id,
      s.carrierCompanyRif,
      s.vehiclePlate,
      s.trailerPlate,
      s.driverId,
      s.parentTripId,
      s.shipmentRequestId,
      s.tripType,
      s.origin,
      s.destination,
      s.corridorWkt,
      s.maxDetourKm,
      s.status,
      s.startAt,
      s.originalEta,
      s.adjustedEta,
      s.returnAvailableAt,
      s.operationalMarginMin,
    );
  }
}
