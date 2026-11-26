import { describe, expect, it } from "vitest";
import { adapt, cityOf } from "@/lib/live-data";
import type { OperationsSnapshotView } from "@/lib/operations.functions";

const VALENCIA = { lat: 10.162, lng: -68.0077 };
const CARACAS = { lat: 10.4806, lng: -66.9036 };

/** Snapshot mínimo pero completo, con la misma forma que devuelve la API. */
function fixture(): OperationsSnapshotView {
  return {
    companyRif: "V300542847",
    generatedAt: "2026-11-26T12:00:00.000Z",
    counts: {
      vehicles: 1,
      trailers: 0,
      members: 1,
      trips: 1,
      activeTrips: 1,
      bookings: 1,
      openShipments: 0,
      anomaliesOpen: 1,
      activeBlocks: 1,
    },
    vehicles: [
      {
        plate: "AAA111",
        bodyType: "CHUTO",
        maxWeightKg: "18000",
        maxVolumeM3: "80",
        requiredLicenseGrade: "5TO_GRADO",
        isTractor: true,
        verificationStatus: "VERIFIED",
        operationalStatus: "AVAILABLE_IDLE",
        lastHeartbeatAt: null,
        location: VALENCIA,
      },
    ],
    trailers: [],
    members: [
      {
        id: "m-1",
        userCedula: "V30054284",
        companyRole: "COMPANY_DRIVER",
        licenseGrade: "5TO_GRADO",
        driverStatus: "ON_TRIP",
        verificationStatus: "VERIFIED",
        isActive: true,
      },
    ],
    trips: [
      {
        id: "t-1",
        status: "IN_TRANSIT",
        tripType: "ONE_WAY",
        origin: VALENCIA,
        destination: CARACAS,
        vehicleId: "AAA111",
        trailerId: null,
        driverId: "m-1",
        shipmentRequestId: "s-1",
        startAt: "2026-11-26T10:00:00.000Z",
        originalEta: "2026-11-26T16:00:00.000Z",
        adjustedEta: "2026-11-26T17:00:00.000Z",
        createdAt: "2026-11-26T09:00:00.000Z",
      },
    ],
    bookings: [
      {
        id: "b-1",
        tripId: "t-1",
        shipmentRequestId: "s-1",
        status: "CONFIRMED",
        confirmationMode: "AUTOMATIC",
        confirmedAt: null,
        fleetAssignmentDeadlineAt: null,
        createdAt: "2026-11-26T09:10:00.000Z",
      },
    ],
    shipments: [
      {
        id: "s-1",
        status: "MATCHED",
        requiredBodyType: "CAVA",
        weightKg: "12000",
        offeredPriceUsd: "1500.00",
        origin: VALENCIA,
        destination: CARACAS,
        pickupWindowStart: "2026-11-26T10:00:00.000Z",
        pickupWindowEnd: "2026-11-26T12:00:00.000Z",
        matchedTripId: "t-1",
        createdAt: "2026-11-26T08:00:00.000Z",
      },
    ],
    balance: {
      companyRif: "V300542847",
      availableUsd: "4280.50",
      pendingUsd: "5350.00",
      currency: "USD",
      updatedAt: "2026-11-26T12:00:00.000Z",
    },
    balanceMovements: [],
    telemetry: [],
    anomalies: [
      {
        id: "a-1",
        tripId: "t-1",
        vehiclePlate: "AAA111",
        anomalyType: "HEARTBEAT_LOST",
        detectedAt: "2026-11-26T11:00:00.000Z",
        speedKmh: null,
        resolvedAt: null,
      },
    ],
    corridorBlocks: [
      {
        id: "c-1",
        tripId: "t-1",
        reason: "DESVIO_CORREDOR",
        center: CARACAS,
        radiusM: 500,
        isActive: true,
        expiresAt: null,
      },
    ],
    roadClosures: [],
    kyc: [
      {
        companyRif: "V300542847",
        companyStatus: "PENDING",
        approvedDocuments: 1,
        pendingDocuments: 1,
        rejectedDocuments: 0,
      },
    ],
  };
}

describe("adapt · read-model real → formas de las pantallas", () => {
  it("mapea viajes, precios, progreso y alertas desde SQL (sin datos de ejemplo)", () => {
    const data = adapt(fixture(), false, null);
    expect(data.error).toBeNull();
    expect(data.counts.activeTrips).toBe(1);
    expect(data.trips).toHaveLength(1);
    expect(data.trips[0]).toMatchObject({
      id: "t-1",
      origin: "Valencia",
      destination: "Caracas",
      status: "IN_TRANSIT",
      plate: "AAA111",
      driver: "V30054284",
      weight: 12000,
      price: 1500,
      progress: 62,
      escrow: "ADVANCE_RELEASED",
      alerts: 1,
    });
    expect(data.trips[0]?.etaAdj).toBeDefined();
  });

  it("mapea flota, cargas, reservas, anomalías y amenazas", () => {
    const data = adapt(fixture(), false, null);
    expect(data.vehicles[0]).toMatchObject({
      plate: "AAA111",
      body: "CHUTO",
      weight: 18000,
      volume: 80,
      license: "5TO_GRADO",
      status: "AVAILABLE_IDLE",
      kyc: "VERIFIED",
    });
    expect(data.shipments[0]).toMatchObject({
      id: "s-1",
      route: "Valencia → Caracas",
      price: 1500,
      status: "MATCHED",
    });
    expect(data.bookings[0]?.route).toBe("Valencia → Caracas");
    expect(data.alerts[0]).toMatchObject({
      trip: "t-1",
      type: "HEARTBEAT_LOST",
      level: "CRITICAL",
    });
    expect(data.threats[0]).toMatchObject({
      id: "c-1",
      trip: "t-1",
      status: "OPEN",
      place: "Caracas",
    });
    expect(data.snapshot?.balance?.availableUsd).toBe("4280.50");
  });

  it("sin snapshot devuelve listas vacías y refleja el error de la API", () => {
    const empty = adapt(undefined, false, new Error("Token expirado"));
    expect(empty.trips).toEqual([]);
    expect(empty.vehicles).toEqual([]);
    expect(empty.counts.trips).toBe(0);
    expect(empty.error).toBe("Token expirado");
    expect(empty.snapshot).toBeUndefined();
  });

  it("cityOf elige la ciudad más cercana", () => {
    expect(cityOf(VALENCIA)).toBe("Valencia");
    expect(cityOf({ lat: 10.48, lng: -66.9 })).toBe("Caracas");
  });
});
