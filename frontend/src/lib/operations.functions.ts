import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Point = z.object({ lat: z.number(), lng: z.number() });

const Vehicle = z.object({
  plate: z.string(),
  bodyType: z.string(),
  maxWeightKg: z.string(),
  maxVolumeM3: z.string().nullable(),
  requiredLicenseGrade: z.string(),
  isTractor: z.boolean(),
  verificationStatus: z.string(),
  operationalStatus: z.string(),
  lastHeartbeatAt: z.string().nullable(),
  location: Point.nullable(),
});

const Trailer = z.object({
  plate: z.string(),
  bodyType: z.string(),
  maxWeightKg: z.string(),
  verificationStatus: z.string(),
  operationalStatus: z.string(),
  location: Point.nullable(),
});

const Member = z.object({
  id: z.string(),
  userCedula: z.string(),
  fullName: z.string().nullable().optional(),
  companyRole: z.string(),
  licenseGrade: z.string().nullable(),
  driverStatus: z.string(),
  verificationStatus: z.string(),
  isActive: z.boolean(),
});

const Trip = z.object({
  id: z.string(),
  status: z.string(),
  tripType: z.string(),
  origin: Point,
  destination: Point,
  vehicleId: z.string().nullable(),
  trailerId: z.string().nullable(),
  driverId: z.string().nullable(),
  shipmentRequestId: z.string().nullable(),
  startAt: z.string().nullable(),
  originalEta: z.string().nullable(),
  adjustedEta: z.string().nullable(),
  createdAt: z.string(),
  sharedSpaceEnabled: z.boolean().optional(),
  sharedAvailableWeightKg: z.string().nullable().optional(),
  sharedAvailableVolumeM3: z.string().nullable().optional(),
});

const Booking = z.object({
  id: z.string(),
  tripId: z.string(),
  shipmentRequestId: z.string(),
  status: z.string(),
  confirmationMode: z.string(),
  confirmedAt: z.string().nullable(),
  fleetAssignmentDeadlineAt: z.string().nullable(),
  createdAt: z.string(),
});

const Shipment = z.object({
  id: z.string(),
  status: z.string(),
  requiredBodyType: z.string(),
  weightKg: z.string(),
  offeredPriceUsd: z.string(),
  origin: Point,
  destination: Point,
  pickupWindowStart: z.string(),
  pickupWindowEnd: z.string(),
  matchedTripId: z.string().nullable(),
  createdAt: z.string(),
  shipperName: z.string().nullable().optional(),
  originAddress: z.string().nullable().optional(),
  destinationAddress: z.string().nullable().optional(),
  productType: z.string().nullable().optional(),
  cargoQuantity: z.number().nullable().optional(),
  allowSharedSpace: z.boolean().optional(),
});

const Balance = z
  .object({
    companyRif: z.string(),
    availableUsd: z.string(),
    pendingUsd: z.string(),
    currency: z.string(),
    updatedAt: z.string(),
  })
  .nullable();

const BalanceMovement = z.object({
  id: z.string(),
  movementType: z.string(),
  direction: z.string(),
  amountUsd: z.string(),
  balanceAfterUsd: z.string(),
  occurredAt: z.string(),
});

const Telemetry = z.object({
  vehiclePlate: z.string(),
  tripId: z.string().nullable(),
  location: Point,
  speedKmh: z.string(),
  heading: z.string().nullable(),
  batteryPct: z.string().nullable(),
  recordedAt: z.string(),
});

const Anomaly = z.object({
  id: z.string(),
  tripId: z.string(),
  vehiclePlate: z.string(),
  anomalyType: z.string(),
  detectedAt: z.string(),
  speedKmh: z.string().nullable(),
  resolvedAt: z.string().nullable(),
});

const CorridorBlock = z.object({
  id: z.string(),
  tripId: z.string(),
  reason: z.string(),
  center: Point,
  radiusM: z.number(),
  isActive: z.boolean(),
  expiresAt: z.string().nullable(),
});

const RoadClosure = z.object({
  id: z.string(),
  tripId: z.string(),
  vehiclePlate: z.string(),
  reportedAt: z.string(),
  location: Point,
});

const Kyc = z.object({
  companyRif: z.string(),
  companyStatus: z.string(),
  approvedDocuments: z.number(),
  pendingDocuments: z.number(),
  rejectedDocuments: z.number(),
});

export const OperationsSnapshot = z.object({
  companyRif: z.string().nullable(),
  generatedAt: z.string(),
  counts: z.object({
    vehicles: z.number(),
    trailers: z.number(),
    members: z.number(),
    trips: z.number(),
    activeTrips: z.number(),
    bookings: z.number(),
    openShipments: z.number(),
    anomaliesOpen: z.number(),
    activeBlocks: z.number(),
  }),
  vehicles: z.array(Vehicle),
  trailers: z.array(Trailer),
  members: z.array(Member),
  trips: z.array(Trip),
  bookings: z.array(Booking),
  shipments: z.array(Shipment),
  balance: Balance,
  balanceMovements: z.array(BalanceMovement),
  telemetry: z.array(Telemetry),
  anomalies: z.array(Anomaly),
  corridorBlocks: z.array(CorridorBlock),
  roadClosures: z.array(RoadClosure),
  kyc: z.array(Kyc),
});

export type OperationsSnapshotView = z.infer<typeof OperationsSnapshot>;

async function requireAccessToken(): Promise<string> {
  const { getCookie } = await import("@tanstack/react-start/server");
  const accessToken = getCookie("srv_access_token");
  if (!accessToken) throw new Error("Inicia sesión para consultar la operación.");
  return accessToken;
}

/** ÚNICA lectura consolidada del panel: GET /operations/snapshot. */
export const getOperationsSnapshot = createServerFn({ method: "GET" }).handler(async () => {
  const { backendGet } = await import("./backend-api.server");
  const token = await requireAccessToken();
  return OperationsSnapshot.parse(await backendGet("/operations/snapshot", token));
});

const TrackingConfig = z.object({
  trackingEnabled: z.boolean(),
  shareLiveLocation: z.boolean(),
  showAffiliation: z.boolean(),
  showTruckAvailability: z.boolean(),
  refreshIntervalSec: z.number(),
  updatedAt: z.string().nullable(),
});

const TrackedUser = z.object({
  cedula: z.string(),
  fullName: z.string().nullable(),
  globalRole: z.string(),
  affiliation: z.enum(["FREELANCER", "CARRIER_COMPANY", "SHIPPER", "ADMIN"]),
  carrierCompanyRif: z.string().nullable(),
  carrierCompanyName: z.string().nullable(),
  isFreelanceSolo: z.boolean(),
  companyRole: z.string().nullable(),
  driverStatus: z.string().nullable(),
  shareLiveLocation: z.boolean(),
});

const TrackedTruck = z.object({
  plate: z.string(),
  bodyType: z.string(),
  maxWeightKg: z.string(),
  maxVolumeM3: z.string().nullable(),
  isTractor: z.boolean(),
  operationalStatus: z.string(),
  availabilityStatus: z.enum(["AVAILABLE", "PENDING_DELIVERY", "UNAVAILABLE"]),
  tripPhase: z.enum(["SALIDA", "REGRESANDO", "EN_BASE"]),
  carrierCompanyRif: z.string(),
  carrierCompanyName: z.string().nullable(),
  isFreelanceSolo: z.boolean(),
  driverCedula: z.string().nullable(),
  driverName: z.string().nullable(),
  activeTripId: z.string().nullable(),
  activeTripStatus: z.string().nullable(),
  shipmentRequestId: z.string().nullable(),
  location: Point.nullable(),
  lastHeartbeatAt: z.string().nullable(),
});

const CarrierOffice = z.object({
  companyRif: z.string(),
  companyName: z.string().nullable(),
  officeAddress: z.string().nullable(),
  location: Point,
});

export const TrackingDirectory = z.object({
  generatedAt: z.string(),
  config: TrackingConfig,
  users: z.array(TrackedUser),
  trucks: z.array(TrackedTruck),
  offices: z.array(CarrierOffice),
});

export type TrackingDirectoryView = z.infer<typeof TrackingDirectory>;
export type TrackingConfigView = z.infer<typeof TrackingConfig>;

const UpdateTrackingConfigInput = z.object({
  trackingEnabled: z.boolean().optional(),
  shareLiveLocation: z.boolean().optional(),
  showAffiliation: z.boolean().optional(),
  showTruckAvailability: z.boolean().optional(),
  refreshIntervalSec: z.number().int().min(5).max(300).optional(),
});

export const getTrackingDirectory = createServerFn({ method: "GET" }).handler(async () => {
  const { backendGet } = await import("./backend-api.server");
  const token = await requireAccessToken();
  return TrackingDirectory.parse(await backendGet("/operations/tracking", token));
});

export const updateTrackingConfig = createServerFn({ method: "POST" })
  .inputValidator(UpdateTrackingConfigInput)
  .handler(async ({ data }) => {
    const { backendRequest } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const res = await backendRequest(
      "/operations/tracking/config",
      { method: "PATCH", body: JSON.stringify(data) },
      token,
    );
    return TrackingConfig.parse(res);
  });

const SendTelemetryInput = z.object({
  vehicleId: z.string().regex(/^[A-Z0-9]{5,10}$/),
  tripId: z.string().min(1),
  driverId: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  speedKmh: z.number().min(0),
  heading: z.number().int().min(0).max(360).optional(),
  batteryPct: z.number().int().min(0).max(100).optional(),
  timestamp: z.string(),
});

export const sendTelemetry = createServerFn({ method: "POST" })
  .inputValidator(SendTelemetryInput)
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const res = await backendPost("/telemetry", data, token);
    return z.object({ status: z.string() }).parse(res);
  });

const UpdateCarrierOfficeInput = z.object({
  officeAddress: z.string().max(240).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const updateCarrierOffice = createServerFn({ method: "POST" })
  .inputValidator(UpdateCarrierOfficeInput)
  .handler(async ({ data }) => {
    const { backendRequest } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const res = await backendRequest(
      "/operations/tracking/office",
      { method: "PATCH", body: JSON.stringify(data) },
      token,
    );
    return CarrierOffice.nullable().parse(res);
  });
