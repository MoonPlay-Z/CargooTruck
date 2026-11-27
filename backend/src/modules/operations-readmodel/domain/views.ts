/**
 * Vistas de LECTURA del panel operativo. Tipos puros: sin NestJS, sin TypeORM.
 * Todos los importes viajan como `string` (NUMERIC en SQL → nunca float).
 */

export interface GeoPointView {
  readonly lat: number;
  readonly lng: number;
}

export interface VehicleView {
  readonly plate: string;
  readonly bodyType: string;
  readonly maxWeightKg: string;
  readonly maxVolumeM3: string | null;
  readonly requiredLicenseGrade: string;
  readonly isTractor: boolean;
  readonly verificationStatus: string;
  readonly operationalStatus: string;
  readonly lastHeartbeatAt: string | null;
  readonly location: GeoPointView | null;
}

export interface TrailerView {
  readonly plate: string;
  readonly bodyType: string;
  readonly maxWeightKg: string;
  readonly verificationStatus: string;
  readonly operationalStatus: string;
  readonly location: GeoPointView | null;
}

export interface MemberView {
  readonly id: string;
  readonly userCedula: string;
  readonly fullName?: string | null;
  readonly companyRole: string;
  readonly licenseGrade: string | null;
  readonly driverStatus: string;
  readonly verificationStatus: string;
  readonly isActive: boolean;
}

export interface TripView {
  readonly id: string;
  readonly status: string;
  readonly tripType: string;
  readonly origin: GeoPointView;
  readonly destination: GeoPointView;
  readonly vehicleId: string | null;
  readonly trailerId: string | null;
  readonly driverId: string | null;
  readonly shipmentRequestId: string | null;
  readonly startAt: string | null;
  readonly originalEta: string | null;
  readonly adjustedEta: string | null;
  readonly createdAt: string;
  readonly sharedSpaceEnabled?: boolean;
  readonly sharedAvailableWeightKg?: string | null;
  readonly sharedAvailableVolumeM3?: string | null;
}

export interface BookingView {
  readonly id: string;
  readonly tripId: string;
  readonly shipmentRequestId: string;
  readonly status: string;
  readonly confirmationMode: string;
  readonly confirmedAt: string | null;
  readonly fleetAssignmentDeadlineAt: string | null;
  readonly createdAt: string;
}

export interface ShipmentView {
  readonly id: string;
  readonly status: string;
  readonly requiredBodyType: string;
  readonly weightKg: string;
  readonly offeredPriceUsd: string;
  readonly origin: GeoPointView;
  readonly destination: GeoPointView;
  readonly pickupWindowStart: string;
  readonly pickupWindowEnd: string;
  readonly matchedTripId: string | null;
  readonly createdAt: string;
  readonly shipperName?: string | null;
  readonly originAddress?: string | null;
  readonly destinationAddress?: string | null;
  readonly productType?: string | null;
  readonly cargoQuantity?: number | null;
  readonly allowSharedSpace?: boolean;
}

export interface BalanceView {
  readonly companyRif: string;
  readonly availableUsd: string;
  readonly pendingUsd: string;
  readonly currency: string;
  readonly updatedAt: string;
}

export interface BalanceMovementView {
  readonly id: string;
  readonly movementType: string;
  readonly direction: string;
  readonly amountUsd: string;
  readonly balanceAfterUsd: string;
  readonly occurredAt: string;
}

export interface TelemetryView {
  readonly vehiclePlate: string;
  readonly tripId: string | null;
  readonly location: GeoPointView;
  readonly speedKmh: string;
  readonly heading: string | null;
  readonly batteryPct: string | null;
  readonly recordedAt: string;
}

export interface AnomalyView {
  readonly id: string;
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly anomalyType: string;
  readonly detectedAt: string;
  readonly speedKmh: string | null;
  readonly resolvedAt: string | null;
}

export interface CorridorBlockView {
  readonly id: string;
  readonly tripId: string;
  readonly reason: string;
  readonly center: GeoPointView;
  readonly radiusM: number;
  readonly isActive: boolean;
  readonly expiresAt: string | null;
}

export interface RoadClosureView {
  readonly id: string;
  readonly tripId: string;
  readonly vehiclePlate: string;
  readonly reportedAt: string;
  readonly location: GeoPointView;
}

export interface KycView {
  readonly companyRif: string;
  readonly companyStatus: string;
  readonly approvedDocuments: number;
  readonly pendingDocuments: number;
  readonly rejectedDocuments: number;
}

export interface OperationsCountsView {
  readonly vehicles: number;
  readonly trailers: number;
  readonly members: number;
  readonly trips: number;
  readonly activeTrips: number;
  readonly bookings: number;
  readonly openShipments: number;
  readonly anomaliesOpen: number;
  readonly activeBlocks: number;
}

/** Snapshot completo del panel. `companyRif=null` ⇒ visión global (ADMIN). */
export interface OperationsSnapshot {
  readonly companyRif: string | null;
  readonly generatedAt: string;
  readonly counts: OperationsCountsView;
  readonly vehicles: readonly VehicleView[];
  readonly trailers: readonly TrailerView[];
  readonly members: readonly MemberView[];
  readonly trips: readonly TripView[];
  readonly bookings: readonly BookingView[];
  readonly shipments: readonly ShipmentView[];
  readonly balance: BalanceView | null;
  readonly balanceMovements: readonly BalanceMovementView[];
  readonly telemetry: readonly TelemetryView[];
  readonly anomalies: readonly AnomalyView[];
  readonly corridorBlocks: readonly CorridorBlockView[];
  readonly roadClosures: readonly RoadClosureView[];
  readonly kyc: readonly KycView[];
}

export type DriverAffiliation = 'FREELANCER' | 'CARRIER_COMPANY' | 'SHIPPER' | 'ADMIN';
export type TruckAvailabilityStatus = 'AVAILABLE' | 'PENDING_DELIVERY' | 'UNAVAILABLE';
export type TripPhaseStatus = 'SALIDA' | 'REGRESANDO' | 'EN_BASE';

export interface CarrierOfficeView {
  readonly companyRif: string;
  readonly companyName: string | null;
  readonly officeAddress: string | null;
  readonly location: GeoPointView;
}

export interface TrackingConfigView {
  readonly trackingEnabled: boolean;
  readonly shareLiveLocation: boolean;
  readonly showAffiliation: boolean;
  readonly showTruckAvailability: boolean;
  readonly refreshIntervalSec: number;
  readonly updatedAt: string | null;
}

export interface TrackedUserView {
  readonly cedula: string;
  readonly fullName: string | null;
  readonly globalRole: string;
  readonly affiliation: DriverAffiliation;
  readonly carrierCompanyRif: string | null;
  readonly carrierCompanyName: string | null;
  readonly isFreelanceSolo: boolean;
  readonly companyRole: string | null;
  readonly driverStatus: string | null;
  readonly shareLiveLocation: boolean;
}

export interface TrackedTruckView {
  readonly plate: string;
  readonly bodyType: string;
  readonly maxWeightKg: string;
  readonly maxVolumeM3: string | null;
  readonly isTractor: boolean;
  readonly operationalStatus: string;
  readonly availabilityStatus: TruckAvailabilityStatus;
  readonly tripPhase: TripPhaseStatus;
  readonly carrierCompanyRif: string;
  readonly carrierCompanyName: string | null;
  readonly isFreelanceSolo: boolean;
  readonly driverCedula: string | null;
  readonly driverName: string | null;
  readonly activeTripId: string | null;
  readonly activeTripStatus: string | null;
  readonly shipmentRequestId: string | null;
  readonly location: GeoPointView | null;
  readonly lastHeartbeatAt: string | null;
}

export interface TrackingDirectoryView {
  readonly generatedAt: string;
  readonly config: TrackingConfigView;
  readonly users: readonly TrackedUserView[];
  readonly trucks: readonly TrackedTruckView[];
  readonly offices: readonly CarrierOfficeView[];
}
