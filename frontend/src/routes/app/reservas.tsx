import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { PrimaryButton } from "@/components/app/Field";
import { usd } from "@/lib/mock";
import { useLegacyOperations } from "@/lib/live-data";

export const Route = createFileRoute("/app/reservas")({ component: Reservas });

function Reservas() {
  const { bookings } = useLegacyOperations();
  const [status, setStatus] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <>
      <PageHeader eyebrow="Cliente" title="Reservas" />
      <div className="grid gap-4">
        {bookings.map((b) => {
          const st = status[b.id] ?? b.status;
          return (
            <div
              key={b.id}
              className="grid gap-4 rounded-2xl border bg-card p-5 sm:grid-cols-[1.5fr_1fr_auto_auto] sm:items-center"
            >
              <div className="min-w-0">
                <p className="font-mono text-xs text-muted-foreground">
                  {b.id} · {b.shipment}
                  {b.backhaul ? " · Retorno" : ""}
                </p>
                <p className="truncate font-display text-lg font-semibold">{b.route}</p>
                <p className="text-sm text-muted-foreground">{b.carrier}</p>
              </div>
              <p className="font-medium">{usd(b.price)}</p>
              <StatusBadge status={st} />
              {st === "PENDING_ASSIGNMENT" ? (
                <PrimaryButton
                  disabled={busy === b.id}
                  onClick={() => {
                    if (
                      !confirm(
                        `¿Confirmar la reserva ${b.id} por ${usd(b.price)}? El pago quedará en escrow.`,
                      )
                    )
                      return;
                    setBusy(b.id);
                    setTimeout(() => {
                      setStatus({ ...status, [b.id]: "CONFIRMED" });
                      setBusy(null);
                    }, 600);
                  }}
                >
                  {busy === b.id ? "Confirmando…" : "Confirmar"}
                </PrimaryButton>
              ) : (
                <span />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
