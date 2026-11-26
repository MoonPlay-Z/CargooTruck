import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, Plus } from "lucide-react";
import { PageHeader, Stat } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { RouteMap } from "@/components/app/RouteMap";
import { alerts, trips, usd } from "@/lib/mock";
import { useRole } from "@/lib/role";

export const Route = createFileRoute("/app/")({ component: Dashboard });

function Dashboard() {
  const { role } = useRole();
  const active = trips.filter((t) => t.status !== "DELIVERED");
  const featured = trips[0]!;
  return (
    <>
      <PageHeader
        eyebrow="Miércoles 25 nov"
        title={role === "SHIPPER" ? "Tus cargas hoy" : "Buen día, Transportes Llanos"}
        actions={
          <Link
            to="/app/cargas/nueva"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
          >
            <Plus className="size-4" />
            Publicar carga
          </Link>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Viajes activos" value={String(active.length)} hint="1 con ETA ajustada" />
        <Stat label="Retornos llenos" value="78%" hint="+12% vs. mes anterior" />
        <Stat label="Saldo disponible" value={usd(4280.5)} hint="En escrow: $5.350,00" />
        <Stat label="Alertas abiertas" value={String(alerts.length)} hint="1 crítica" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Link
          to="/app/viajes/$tripId"
          params={{ tripId: featured.id }}
          className="group rounded-2xl border bg-card p-5"
        >
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <p className="font-mono text-xs text-muted-foreground">{featured.id}</p>
              <p className="truncate font-display text-xl font-semibold">
                {featured.origin} → {featured.destination}
              </p>
            </div>
            <ArrowUpRight className="size-5 shrink-0 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
          <RouteMap progress={featured.progress} className="mt-4 h-56" />
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge status={featured.status} />
            <span className="text-muted-foreground">
              {featured.driver} · {featured.plate}
            </span>
            <span className="ml-auto font-mono">ETA {featured.etaAdj}</span>
          </div>
        </Link>
        <div className="rounded-2xl border bg-card p-5">
          <h2 className="font-display text-lg font-semibold">Alertas recientes</h2>
          <ul className="mt-4 divide-y">
            {alerts.map((a) => (
              <li key={a.id} className="flex items-start gap-3 py-3">
                <StatusBadge status={a.level} className="mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm">{a.text}</p>
                  <p className="text-xs text-muted-foreground">
                    {a.trip} · {a.time}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
