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
