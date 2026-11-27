import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Navigation, LocateFixed, Check, ListOrdered, Crosshair, Radio } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Card, PrimaryButton, GhostButton } from "@/components/app/Field";
import { LiveMap } from "@/components/app/LiveMap";
import { CITY_POS } from "@/lib/geo";
import { decodePolyline } from "@/lib/polyline";
import {
  getOperationsSnapshot,
  getTrackingDirectory,
  sendTelemetry,
} from "@/lib/operations.functions";
import { computeRoute, type RouteStep } from "@/lib/route.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/gps")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Modo ruta GPS — CargooTruck" },
      {
        name: "description",
        content: "Navegación GPS local; el envío de telemetría requiere integración adicional.",
      },
      { property: "og:title", content: "Modo ruta GPS" },
      { property: "og:description", content: "Instrucciones de ruta locales." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Gps,
});

const STOPS = ["San Carlos", "Valencia", "Maracay", "Caracas"];
const TERMINAL_TRIP_STATUSES = new Set(["DELIVERED", "CANCELLED_BY_INCIDENT"]);
type Pos = { lat: number; lng: number; speed: number; heading: number | null };

function Gps() {
  const route = useServerFn(computeRoute);
  const fetchSnapshot = useServerFn(getOperationsSnapshot);
  const fetchTracking = useServerFn(getTrackingDirectory);
  const postTelemetry = useServerFn(sendTelemetry);

  const [pos, setPos] = useState<Pos | null>(null);
  const [err, setErr] = useState("");
  const [on, setOn] = useState(false);
  const [done, setDone] = useState(0);
  const [path, setPath] = useState<{ lat: number; lng: number }[]>([]);
  const [steps, setSteps] = useState<RouteStep[]>([]);
  const [summary, setSummary] = useState("");
  const [routeErr, setRouteErr] = useState("");
  const [follow, setFollow] = useState(true);
  const [showSteps, setShowSteps] = useState(false);
  const [telemetryStatus, setTelemetryStatus] = useState<string | null>(null);
  const [telemetryErr, setTelemetryErr] = useState<string | null>(null);
  const lastSentAt = useRef<number>(0);

  const snapshotQuery = useQuery({
    queryKey: ["backend-operations-snapshot", "gps"],
    queryFn: () => fetchSnapshot(),
  });
  const trackingQuery = useQuery({
    queryKey: ["tracking-directory", "gps"],
    queryFn: () => fetchTracking(),
    refetchInterval: 15_000,
  });

  const activeTrip = (snapshotQuery.data?.trips ?? []).find(
    (t) => !TERMINAL_TRIP_STATUSES.has(t.status) && t.vehicleId !== null && t.driverId !== null,
  );
  const truckMarkers = (trackingQuery.data?.trucks ?? [])
    .filter((t) => t.location !== null && (t.driverCedula !== null || t.driverName !== null))
    .map((t) => ({
      id: t.plate,
      plate: t.plate,
      lat: t.location!.lat,
      lng: t.location!.lng,
      speed: 0,
      heading: 0,
      driverName: t.driverName ?? t.driverCedula,
      bodyType: t.bodyType,
      availabilityLabel:
        t.availabilityStatus === "AVAILABLE"
          ? "Disponible"
          : t.availabilityStatus === "PENDING_DELIVERY"
            ? "Con tarea pendiente"
            : "No disponible",
      tripPhaseLabel:
        t.tripPhase === "REGRESANDO"
          ? "Ya regresando"
          : t.tripPhase === "SALIDA"
            ? "Saliendo"
            : "En base",
      markerKind: "TRUCK" as const,
    }));
  const officeMarkers = (trackingQuery.data?.offices ?? []).map((o) => ({
    id: `office-${o.companyRif}`,
    plate: o.officeAddress ?? o.companyRif,
    lat: o.location.lat,
    lng: o.location.lng,
    speed: 0,
    heading: 0,
    markerKind: "OFFICE" as const,
    officeName: o.companyName ?? o.companyRif,
  }));
  const mapVehicles = [...truckMarkers, ...officeMarkers];
  useEffect(() => {
    if (!on) return;
    if (!("geolocation" in navigator)) {
      setErr("Este teléfono no tiene GPS disponible.");
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setErr("");
        setPos({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          speed: Math.max(0, (p.coords.speed ?? 0) * 3.6),
          heading: p.coords.heading,
        });
      },
      () => setErr("Activa la ubicación del teléfono y da permiso para continuar."),
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [on]);

  // Calcula la ruta cuando hay ubicación o cambia la parada
  const hasPos = pos !== null;
  useEffect(() => {
    if (!hasPos || !pos) return;
    const stops = STOPS.slice(done)
      .map((c) => CITY_POS[c])
      .filter((x): x is { lat: number; lng: number } => !!x);
    if (stops.length === 0) {
      setPath([]);
      setSteps([]);
      return;
    }
    setRouteErr("");
    route({ data: { origin: { lat: pos.lat, lng: pos.lng }, stops } }).then((r) => {
      if ("error" in r) {
        setRouteErr(r.error);
        return;
      }
      setPath(decodePolyline(r.polyline));
      setSteps(r.steps);
      const h = Math.floor(r.seconds / 3600),
        m = Math.round((r.seconds % 3600) / 60);
      setSummary(`${Math.round(r.meters / 1000)} km · ${h ? `${h} h ` : ""}${m} min`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPos, done]);

  // Enviar telemetría al backend cuando el GPS está activo y hay viaje + vehículo + chofer asignados
  useEffect(() => {
    if (!on || !pos || !activeTrip?.vehicleId || !activeTrip?.driverId) return;
    const now = Date.now();
    if (now - lastSentAt.current < 10_000) return;
    lastSentAt.current = now;

    postTelemetry({
      data: {
        vehicleId: activeTrip.vehicleId,
        tripId: activeTrip.id,
        driverId: activeTrip.driverId,
        lat: pos.lat,
        lng: pos.lng,
        speedKmh: Math.round(pos.speed * 10) / 10,
        ...(pos.heading !== null && Number.isFinite(pos.heading)
          ? { heading: Math.max(0, Math.min(360, Math.round(pos.heading))) }
          : {}),
        timestamp: new Date(now).toISOString(),
      },
    })
      .then(() => {
        setTelemetryErr(null);
        setTelemetryStatus(
          `Transmitiendo (${activeTrip.vehicleId}) · ${new Date(now).toLocaleTimeString("es-VE")}`,
        );
      })
      .catch((e: unknown) => {
        setTelemetryErr(e instanceof Error ? e.message : "Error enviando telemetría.");
      });
  }, [on, pos, activeTrip?.id, activeTrip?.vehicleId, activeTrip?.driverId, postTelemetry]);

  const next = STOPS[done];
  const current = steps[0];

  return (
    <>
      <PageHeader eyebrow="Chofer" title="Modo ruta" />
      {!on ? (
        <Card className="mb-6 text-center">
          <LocateFixed className="mx-auto size-10" />
          <p className="mt-3 text-lg font-semibold">Activa el GPS para empezar</p>
          <p className="text-sm text-muted-foreground">
            Verás el camino en el mapa con las indicaciones de por dónde ir.
          </p>
          <PrimaryButton className="mt-4 w-full py-4 text-base" onClick={() => setOn(true)}>
            Activar GPS
          </PrimaryButton>
        </Card>
      ) : (
        <div className="mb-6 overflow-hidden rounded-2xl border bg-card">
          {next && (
            <div className="bg-primary p-4 text-primary-foreground">
              <p className="text-xs opacity-80">
                Parada {done + 1} de {STOPS.length}: {next}
                {summary ? ` · ${summary}` : ""}
              </p>
              <p className="mt-1 text-lg font-semibold leading-snug">
                {current
                  ? current.text
                  : err || routeErr || (pos ? "Calculando la ruta…" : "Buscando tu ubicación…")}
              </p>
              {current && current.meters > 0 && (
                <p className="text-sm opacity-80">
                  en{" "}
                  {current.meters >= 1000
                    ? `${(current.meters / 1000).toFixed(1)} km`
                    : `${current.meters} m`}
                </p>
              )}
            </div>
          )}
          <div className="relative h-[60vh] min-h-[360px]">
            <LiveMap me={pos} path={path} vehicles={mapVehicles} follow={follow} />
            <button
              onClick={() => setFollow((f) => !f)}
              className={cn(
                "absolute right-3 top-3 grid size-11 place-items-center rounded-full border shadow-sm",
                follow ? "bg-accent" : "bg-card",
              )}
              aria-label="Seguir mi posición"
            >
              <Crosshair className="size-5" />
            </button>
          </div>
          <div className="grid gap-2 p-3">
            {next ? (
              <>
                <GhostButton
                  className="w-full py-4 text-base"
                  onClick={() => setDone((d) => d + 1)}
                >
                  <Check className="size-5" />
                  Llegué a {next}
                </GhostButton>
                <GhostButton className="w-full" onClick={() => setShowSteps((s) => !s)}>
                  <ListOrdered className="size-4" />
                  {showSteps ? "Ocultar" : "Ver"} todas las indicaciones ({steps.length})
                </GhostButton>
                {showSteps && (
                  <ol className="max-h-72 overflow-auto rounded-xl border text-sm">
                    {steps.map((s, i) => (
                      <li key={i} className="border-b p-3 last:border-0">
                        {s.text}
                        <span className="block text-xs text-muted-foreground">
                          {s.meters >= 1000
                            ? `${(s.meters / 1000).toFixed(1)} km`
                            : `${s.meters} m`}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
                {CITY_POS[next] && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${CITY_POS[next]!.lat},${CITY_POS[next]!.lng}&travelmode=driving`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground underline"
                  >
                    <Navigation className="size-4" />
                    Abrir en la app de Google Maps
                  </a>
                )}
              </>
            ) : (
              <div className="p-4 text-center">
                <Check className="mx-auto size-8" />
                <p className="font-semibold">Ruta completada</p>
                <GhostButton className="mt-2" onClick={() => setDone(0)}>
                  Reiniciar
                </GhostButton>
              </div>
            )}
          </div>
        </div>
      )}

      <Card>
        <div className="flex items-center gap-2 font-semibold">
          <Radio className="size-4 text-primary" />
          Compartir posición y mapa de flota
        </div>
        {activeTrip ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Viaje activo <span className="font-mono">{activeTrip.id.slice(0, 8)}</span> · Vehículo{" "}
            <span className="font-mono">{activeTrip.vehicleId}</span>.{" "}
            {telemetryStatus ?? (on ? "Esperando próxima lectura GPS…" : "Activa el GPS para transmitir tu ubicación en vivo.")}
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            En espera de viaje activo con vehículo y chofer asignados para transmitir telemetría. El
            mapa muestra {mapVehicles.length} vehículo(s) con ubicación reportada en la flota.
          </p>
        )}
        {telemetryErr && (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {telemetryErr}
          </p>
        )}
      </Card>
    </>
  );
}
