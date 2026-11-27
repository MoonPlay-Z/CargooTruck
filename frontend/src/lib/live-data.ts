import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { CITY_POS, distanceKm } from "./geo";
import { getOperationsSnapshot, type OperationsSnapshotView } from "./operations.functions";
import type * as Mock from "./mock";

/**
 * Adaptador del read-model REAL (`GET /operations/snapshot`) a las formas que ya
 * consumen las pantallas. Así ningún módulo vuelve a leer datos de demostración
 * y el cambio en cada pantalla se reduce a una línea de import + un hook.
 */
export interface MemberEntry {
  id: string;
  name: string;
  cedula: string;
  role: string;
  license: string;
  status: string;
  kyc: string;
}

export interface LegacyOperations {
  trips: typeof Mock.trips;
  shipments: typeof Mock.shipments;
  vehicles: typeof Mock.vehicles;
  members: MemberEntry[];
  alerts: typeof Mock.alerts;
  kycQueue: typeof Mock.kycQueue;
  trailers: typeof Mock.trailers;
  bookings: typeof Mock.bookings;
  threats: typeof Mock.threats;
  freelancers: typeof Mock.freelancers;
  counts: OperationsSnapshotView["counts"];
  snapshot: OperationsSnapshotView | undefined;
  isLoading: boolean;
  error: string | null;
}

const EMPTY_COUNTS: OperationsSnapshotView["counts"] = {
  vehicles: 0,
  trailers: 0,
  members: 0,
  trips: 0,
  activeTrips: 0,
  bookings: 0,
  openShipments: 0,
  anomaliesOpen: 0,
  activeBlocks: 0,
};

export function cityOf(point: { lat: number; lng: number }): string {
  let best = "—";
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [name, position] of Object.entries(CITY_POS)) {
    const d = distanceKm(point, position);
    if (d < bestDistance) {
      bestDistance = d;
      best = name;
    }
  }
  return best;
}

function timeOf(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit" });
}

function dateWindow(start: string, end: string): string {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString("es-VE", { day: "2-digit", month: "short" });
  return `${fmt(start)} · ${timeOf(start)}–${timeOf(end)}`;
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return "—";
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "ahora";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.round(hours / 24)} d`;
}

const PROGRESS: Record<string, number> = {
  AVAILABLE_IDLE: 0,
  EN_ROUTE_TO_PICKUP: 12,
  AT_PICKUP_LOADING: 25,
  IN_TRANSIT: 62,
  PAUSED_ROUTINE: 45,
  PAUSED_INCIDENT: 45,
  AT_DELIVERY_UNLOADING: 88,
  SECURITY_ALERT: 50,
  OUT_OF_SERVICE: 50,
  DELIVERED: 100,
  CANCELLED_BY_INCIDENT: 100,
};

const ANOMALY_LEVEL: Record<string, string> = {
  HEARTBEAT_LOST: "CRITICAL",
  UNJUSTIFIED_STOP: "HIGH",
  ROUTE_DEVIATION: "MEDIUM",
  AUTO_ANOMALY_DETECTED: "LOW",
};

const ANOMALY_TEXT: Record<string, string> = {
  HEARTBEAT_LOST: "Sin señal de telemetría",
  UNJUSTIFIED_STOP: "Parada no justificada",
  ROUTE_DEVIATION: "Desvío del corredor",
  AUTO_ANOMALY_DETECTED: "Anomalía detectada automáticamente",
};

export function adapt(
  snapshot: OperationsSnapshotView | undefined,
  isLoading: boolean,
  error: unknown,
): LegacyOperations {
  const empty: LegacyOperations = {
    trips: [],
    shipments: [],
    vehicles: [],
    members: [],
    alerts: [],
    kycQueue: [],
    trailers: [],
    bookings: [],
    threats: [],
    freelancers: [],
    counts: EMPTY_COUNTS,
    snapshot,
    isLoading,
    error: error instanceof Error ? error.message : error ? "Error de consulta" : null,
  };
  if (!snapshot) return empty;

  const shipmentById = new Map(snapshot.shipments.map((s) => [s.id, s]));
  const memberById = new Map(snapshot.members.map((m) => [m.id, m]));
  const routeOf = (shipmentId: string | null): string => {
    const s = shipmentId ? shipmentById.get(shipmentId) : undefined;
    return s ? `${cityOf(s.origin)} → ${cityOf(s.destination)}` : "—";
  };
  const priceOf = (shipmentId: string | null): number => {
    const s = shipmentId ? shipmentById.get(shipmentId) : undefined;
    return s ? Number(s.offeredPriceUsd) : 0;
  };
  const weightOf = (shipmentId: string | null): number => {
    const s = shipmentId ? shipmentById.get(shipmentId) : undefined;
    return s ? Number(s.weightKg) : 0;
  };
  const memberLabel = (memberId: string | null): string => {
    if (!memberId) return "—";
    const m = memberById.get(memberId);
    if (!m) return memberId;
    return m.fullName ? `${m.fullName} (${m.userCedula})` : m.userCedula;
  };
  const driverOf = (vehicleId: string | null): string => {
    if (!vehicleId) return "—";
    const trip = snapshot.trips.find((t) => t.vehicleId === vehicleId);
    return memberLabel(trip?.driverId ?? null);
  };

  return {
    ...empty,
    counts: snapshot.counts,
    trips: snapshot.trips.map((t) => ({
      id: t.id,
      origin: cityOf(t.origin),
      destination: cityOf(t.destination),
      status: t.status,
      eta: timeOf(t.adjustedEta ?? t.originalEta),
      ...(t.adjustedEta && t.adjustedEta !== t.originalEta
        ? { etaAdj: timeOf(t.adjustedEta) }
        : {}),
      plate: t.vehicleId ?? "—",
      driver: memberLabel(t.driverId),
      cargo: shipmentById.get(t.shipmentRequestId ?? "")?.requiredBodyType ?? "Carga general",
      weight: weightOf(t.shipmentRequestId),
      price: priceOf(t.shipmentRequestId),
      progress: PROGRESS[t.status] ?? 0,
      escrow:
        t.status === "DELIVERED"
          ? "RELEASED"
          : t.status === "IN_TRANSIT"
            ? "ADVANCE_RELEASED"
            : "HELD",
      ...(t.tripType === "BACKHAUL" ? { backhaul: "CONFIRMED" } : {}),
      alerts: snapshot.anomalies.filter((a) => a.tripId === t.id && a.resolvedAt === null).length,
    })),
    shipments: snapshot.shipments.map((s) => ({
      id: s.id,
      route: `${cityOf(s.origin)} → ${cityOf(s.destination)}`,
      body: s.requiredBodyType,
      weight: Number(s.weightKg),
      price: Number(s.offeredPriceUsd),
      status: s.status,
      window: dateWindow(s.pickupWindowStart, s.pickupWindowEnd),
    })),
    vehicles: snapshot.vehicles.map((v) => ({
      plate: v.plate,
      body: v.bodyType,
      weight: Number(v.maxWeightKg),
      volume: Number(v.maxVolumeM3 ?? 0),
      license: v.requiredLicenseGrade,
      driver: driverOf(v.plate),
      status: v.operationalStatus,
      kyc: v.verificationStatus,
    })),
    members: snapshot.members.map((m) => ({
      id: m.id,
      name: m.fullName ?? m.userCedula,
      cedula: m.userCedula,
      role: m.companyRole,
      license: m.licenseGrade ?? "—",
      status: m.driverStatus,
      kyc: m.verificationStatus,
    })),
    alerts: snapshot.anomalies.map((a, index) => ({
      id: index + 1,
      type: a.anomalyType,
      trip: a.tripId,
      level: ANOMALY_LEVEL[a.anomalyType] ?? "LOW",
      time: relativeTime(a.detectedAt),
      text: `${ANOMALY_TEXT[a.anomalyType] ?? a.anomalyType} · ${a.vehiclePlate}`,
    })),
    kycQueue: snapshot.kyc.map((k) => ({
      type: "CARRIER_COMPANY",
      id: k.companyRif,
      name: k.companyRif,
      docs: {
        RIF: k.pendingDocuments > 0 ? "PENDING_REVIEW" : "APPROVED",
        CARGO_POLICY:
          k.rejectedDocuments > 0
            ? "REJECTED"
            : k.pendingDocuments > 0
              ? "PENDING_REVIEW"
              : "APPROVED",
      },
    })),
    trailers: snapshot.trailers.map((t) => ({
      plate: t.plate,
      body: t.bodyType,
      weight: Number(t.maxWeightKg),
      volume: 0,
      linkedTo: snapshot.trips.find((trip) => trip.trailerId === t.plate)?.vehicleId ?? "—",
      kyc: t.verificationStatus,
    })),
    bookings: snapshot.bookings.map((b) => ({
      id: b.id,
      shipment: b.shipmentRequestId,
      route: routeOf(b.shipmentRequestId),
      carrier: snapshot.companyRif ?? "—",
      price: priceOf(b.shipmentRequestId),
      status: b.status,
      backhaul: false,
    })),
    threats: [
      ...snapshot.corridorBlocks.map((b) => ({
        id: b.id,
        trip: b.tripId,
        driver: "—",
        kind: b.reason,
        place: cityOf(b.center),
        time: b.expiresAt ? relativeTime(b.expiresAt) : "—",
        status: b.isActive ? "OPEN" : "RESOLVED",
        silent: b.isActive,
      })),
      ...snapshot.roadClosures.map((c) => ({
        id: c.id,
        trip: c.tripId,
        driver: c.vehiclePlate,
        kind: "Cierre de vía reportado",
        place: cityOf(c.location),
        time: relativeTime(c.reportedAt),
        status: "OPEN",
        silent: false,
      })),
    ],
    freelancers: snapshot.members
      .filter((m) => m.companyRole === "COMPANY_DRIVER")
      .map((m) => ({
        id: m.id,
        name: m.userCedula,
        cedula: m.userCedula,
        license: m.licenseGrade ?? "—",
        vehicle: "—",
        body: "—",
        status: m.driverStatus,
        kyc: m.verificationStatus,
        rating: 0,
        trips: 0,
        zone: "—",
      })),
  };
}

/** Una sola query compartida por todas las pantallas (React Query la deduplica). */
export function useLegacyOperations(): LegacyOperations {
  const list = useServerFn(getOperationsSnapshot);
  const query = useQuery({
    queryKey: ["operations-snapshot"],
    queryFn: () => list(),
  });
  return useMemo(
    () => adapt(query.data, query.isLoading, query.error),
    [query.data, query.isLoading, query.error],
  );
}
