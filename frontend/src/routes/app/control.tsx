import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader, Stat } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { RouteMap } from "@/components/app/RouteMap";
import { DriverQrCard } from "@/components/app/DriverQrCard";
import { useLegacyOperations } from "@/lib/live-data";

export const Route = createFileRoute("/app/control")({ component: Control });

function Control() {
  const { alerts, kycQueue, trips, counts, isLoading, error } = useLegacyOperations();
  const active = trips.filter((t) => t.status !== "DELIVERED");
  const critical = alerts.filter((a) => a.level === "CRITICAL").length;
  const progress = active.length > 0 ? Math.round(active[0]!.progress) : 0;
  const featuredTripId = active[0]?.id;
  return (
    <>
      <PageHeader eyebrow="Admin · en vivo" title="Torre de control" />
      {isLoading && <p className="text-sm text-muted-foreground">Consultando la operación…</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Viajes activos" value={String(counts.activeTrips)} />
        <Stat label="Alertas críticas" value={String(critical)} />
        <Stat label="Corredores bloqueados" value={String(counts.activeBlocks)} />
        <Stat label="KYC pendiente" value={String(kycQueue.length)} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex flex-col gap-4">
          <RouteMap progress={progress} className="h-80" />
          <div className="grid gap-3 sm:grid-cols-3">
            {trips
              .filter((t) => t.status !== "DELIVERED")
              .map((t) => (
                <Link
                  key={t.id}
                  to="/app/viajes/$tripId"
                  params={{ tripId: t.id }}
                  className="rounded-xl border bg-card p-4 hover:border-ring"
                >
                  <p className="font-mono text-xs text-muted-foreground">{t.id}</p>
                  <p className="truncate text-sm font-medium">
                    {t.origin} → {t.destination}
                  </p>
                  <StatusBadge status={t.status} className="mt-2" />
                </Link>
              ))}
          </div>
          <DriverQrCard {...(featuredTripId ? { tripId: featuredTripId } : {})} />
        </div>
        <div className="rounded-2xl border bg-card">
          <div className="flex items-center justify-between border-b p-5">
            <h2 className="font-display text-lg font-semibold">Alertas</h2>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="size-2 animate-pulse rounded-full bg-destructive" />
              En vivo
            </span>
          </div>
          <ul className="divide-y">
            {[...alerts]
              .sort((a) => (a.level === "CRITICAL" ? -1 : 1))
              .map((a) => (
                <li key={a.id} className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={a.level} />
                    <span className="text-xs text-muted-foreground">{a.time}</span>
                  </div>
                  <p className="mt-2 text-sm">{a.text}</p>
                  <div className="mt-3 flex gap-3 text-xs font-medium">
                    <Link
                      to="/app/viajes/$tripId"
                      params={{ tripId: a.trip }}
                      className="underline"
                    >
                      Abrir {a.trip}
                    </Link>
                    <button className="text-muted-foreground hover:text-foreground">
                      Limpiar incidente
                    </button>
                  </div>
                </li>
              ))}
          </ul>
        </div>
      </div>
    </>
  );
}
