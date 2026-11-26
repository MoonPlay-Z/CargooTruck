import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Navigation, LocateFixed, Check, ListOrdered, Crosshair } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Card, PrimaryButton, GhostButton } from "@/components/app/Field";
import { LiveMap } from "@/components/app/LiveMap";
import { CITY_POS } from "@/lib/geo";
import { decodePolyline } from "@/lib/polyline";
import { computeRoute, type RouteStep } from "@/lib/route.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/gps")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Modo ruta GPS — Sin Retorno Vacío" },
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
type Pos = { lat: number; lng: number; speed: number; heading: number | null };

function Gps() {
  const route = useServerFn(computeRoute);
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
            <LiveMap me={pos} path={path} vehicles={[]} follow={follow} />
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
        <p className="font-semibold">Compartir posición y mapa de flota</p>
        <p className="mt-1 text-sm text-muted-foreground">
          No está conectado: la API requiere vehículo, viaje y chofer verificados. No se envían
          posiciones a Supabase ni se muestran ubicaciones de terceros de una fuente no autorizada.
        </p>
      </Card>
    </>
  );
}
