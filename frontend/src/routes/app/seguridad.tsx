import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { PrimaryButton } from "@/components/app/Field";
import { useLegacyOperations } from "@/lib/live-data";

export const Route = createFileRoute("/app/seguridad")({ component: Seguridad });

function Seguridad() {
  const { threats } = useLegacyOperations();
  const [resolved, setResolved] = useState<string[]>([]);
  return (
    <>
      <PageHeader eyebrow="Admin" title="Seguridad" />
      <div className="grid gap-4">
        {threats.map((t) => {
          const done = t.status === "RESOLVED" || resolved.includes(t.id);
          return (
            <div key={t.id} className="rounded-2xl border bg-card p-5">
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-4">
                <div className="grid size-10 place-items-center rounded-xl bg-destructive/15 text-destructive">
                  <ShieldAlert className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-lg font-semibold">{t.kind}</p>
                  <p className="text-sm text-muted-foreground">
                    {t.trip} · {t.driver} · {t.place} · {t.time}
                  </p>
                  {t.silent && (
                    <p className="mt-2 text-xs font-medium">
                      Modo silencioso: no se muestran avisos al chofer.
                    </p>
                  )}
                </div>
                <StatusBadge status={done ? "COMPLETED" : "CRITICAL"} />
              </div>
              {!done && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <PrimaryButton
                    onClick={() => {
                      if (
                        confirm(
                          "¿Marcar la amenaza como atendida? El escrow seguirá congelado hasta revisión.",
                        )
                      )
                        setResolved([...resolved, t.id]);
                    }}
                  >
                    Marcar atendida
                  </PrimaryButton>
                  <span className="self-center text-xs text-muted-foreground">
                    Escrow del viaje congelado por seguridad.
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
