import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Stat } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { AccentButton, Card, Field, TextInput } from "@/components/app/Field";
import { trips, usd } from "@/lib/mock";
import { moneyBreakdown } from "@/lib/money";

export const Route = createFileRoute("/app/escrow")({ component: Escrow });

function Escrow() {
  return (
    <>
      <PageHeader eyebrow="Finanzas" title="Escrow y retiros" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Saldo disponible" value={usd(4280.5)} />
        <Stat label="Retenido en escrow" value={usd(5350)} />
        <Stat label="Anticipos liberados" value={usd(583.28)} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="divide-y rounded-2xl border bg-card">
          {trips.map((t) => {
            const m = moneyBreakdown(t.price);
            return (
              <div
                key={t.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-5 sm:grid-cols-[1fr_auto_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {t.origin} → {t.destination}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {t.id} · bruto {usd(m.gross)}
                  </p>
                </div>
                <p className="text-right font-display text-lg font-semibold">{usd(m.net)}</p>
                <StatusBadge status={t.escrow} />
              </div>
            );
          })}
        </div>
        <Card>
          <h2 className="font-display text-lg font-semibold">Retirar saldo</h2>
          <Field label="Monto (USD)" className="mt-4">
            <TextInput type="number" step="0.01" max={4280.5} placeholder="0,00" />
          </Field>
          <AccentButton className="mt-4 w-full">Retirar</AccentButton>
          <p className="mt-3 text-xs text-muted-foreground">
            Comisión de plataforma 8–12%, descontada del payout. Anticipo: 35% del neto.
          </p>
        </Card>
      </div>
    </>
  );
}
