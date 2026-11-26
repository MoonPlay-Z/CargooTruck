import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader, Stat } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { GhostButton } from "@/components/app/Field";
import { useLegacyOperations } from "@/lib/live-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/anomalias")({ component: Anomalias });

const TYPE: Record<string, string> = {
  UNJUSTIFIED_STOP: "Parada no justificada",
  ROUTE_DEVIATION: "Desvío de ruta",
  HEARTBEAT_LOST: "Sin señal",
  AUTO_ANOMALY_DETECTED: "Anomalía automática",
};

function Anomalias() {
  const { alerts } = useLegacyOperations();
  const [filter, setFilter] = useState("ALL");
  const [ack, setAck] = useState<number[]>([]);
  const list = alerts.filter((a) => filter === "ALL" || a.type === filter);
  return (
    <>
      <PageHeader eyebrow="Admin" title="Anomalías" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Abiertas" value={String(alerts.length - ack.length)} />
        <Stat
          label="Críticas"
          value={String(alerts.filter((a) => a.level === "CRITICAL").length)}
        />
        <Stat label="Revisadas" value={String(ack.length)} />
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        {["ALL", ...Object.keys(TYPE)].map((k) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={cn(
              "rounded-xl border px-3 py-1.5 text-xs font-medium",
              filter === k ? "bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {k === "ALL" ? "Todas" : TYPE[k]}
          </button>
        ))}
      </div>
      <ul className="mt-4 grid gap-3">
        {list.map((a) => (
          <li
            key={a.id}
            className={cn(
              "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4",
              ack.includes(a.id) && "opacity-60",
            )}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={a.level} />
                <span className="text-xs font-medium">{TYPE[a.type]}</span>
              </div>
              <p className="mt-1 text-sm">{a.text}</p>
              <p className="text-xs text-muted-foreground">
                <Link to="/app/viajes/$tripId" params={{ tripId: a.trip }} className="underline">
                  {a.trip}
                </Link>{" "}
                · {a.time}
              </p>
            </div>
            <GhostButton disabled={ack.includes(a.id)} onClick={() => setAck([...ack, a.id])}>
              {ack.includes(a.id) ? "Revisada" : "Marcar revisada"}
            </GhostButton>
          </li>
        ))}
      </ul>
    </>
  );
}
