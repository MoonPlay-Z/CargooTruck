import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { kg, usd } from "@/lib/mock";
import { useLegacyOperations } from "@/lib/live-data";

export const Route = createFileRoute("/app/viajes/")({ component: Trips });

function Trips() {
  const { trips } = useLegacyOperations();
  return (
    <>
      <PageHeader eyebrow="Operación" title="Viajes" />
      <div className="grid gap-4">
        {trips.map((t) => (
          <Link
            key={t.id}
            to="/app/viajes/$tripId"
            params={{ tripId: t.id }}
            className="grid gap-4 rounded-2xl border bg-card p-5 transition hover:border-ring sm:grid-cols-[1.5fr_1fr_1fr_auto] sm:items-center"
          >
            <div className="min-w-0">
              <p className="font-mono text-xs text-muted-foreground">
                {t.id} · {t.plate}
              </p>
              <p className="truncate font-display text-lg font-semibold">
                {t.origin} → {t.destination}
              </p>
              <p className="truncate text-sm text-muted-foreground">
                {t.cargo} · {kg(t.weight)}
              </p>
            </div>
            <div>
              <div className="h-1.5 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${t.progress}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {t.progress}% · ETA {t.etaAdj ?? t.eta}
              </p>
            </div>
            <div className="text-sm">
              <p className="font-medium">{usd(t.price)}</p>
              <p className="text-muted-foreground">{t.driver}</p>
            </div>
            <StatusBadge status={t.status} />
          </Link>
        ))}
      </div>
    </>
  );
}
