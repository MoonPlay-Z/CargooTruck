import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader, Stat } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { AccentButton, Card, Field, TextInput } from "@/components/app/Field";
import { usd } from "@/lib/mock";
import { useLegacyOperations } from "@/lib/live-data";
import { moneyBreakdown } from "@/lib/money";
import { withdrawCarrierBalance } from "@/lib/backend.functions";

export const Route = createFileRoute("/app/escrow")({ component: Escrow });

function Escrow() {
  const queryClient = useQueryClient();
  const { trips, snapshot, isLoading, error } = useLegacyOperations();
  const [amount, setAmount] = useState("");
  const withdrawFn = useServerFn(withdrawCarrierBalance);
  const withdrawMutation = useMutation({
    mutationFn: () => withdrawFn({ data: { amountUsd: amount.trim() } }),
    onSuccess: () => {
      toast.success("Retiro procesado");
      setAmount("");
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "No se pudo procesar el retiro.");
    },
  });
  const available = Number(snapshot?.balance?.availableUsd ?? 0);
  const pending = Number(snapshot?.balance?.pendingUsd ?? 0);
  const advances = (snapshot?.balanceMovements ?? [])
    .filter((m) => m.movementType.toUpperCase().includes("ADVANCE"))
    .reduce((sum, m) => sum + Number(m.amountUsd), 0);
  return (
    <>
      <PageHeader eyebrow="Finanzas" title="Escrow y retiros" />
      {isLoading && <p className="text-sm text-muted-foreground">Consultando saldos…</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Saldo disponible" value={usd(available)} />
        <Stat label="Pendiente en escrow" value={usd(pending)} />
        <Stat label="Anticipos liberados" value={usd(advances)} />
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
            <TextInput
              type="number"
              step="0.01"
              min="0.01"
              max={available}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </Field>
          <AccentButton
            type="button"
            className="mt-4 w-full"
            disabled={withdrawMutation.isPending || !amount.trim()}
            onClick={() => withdrawMutation.mutate()}
          >
            {withdrawMutation.isPending ? "Procesando…" : "Retirar"}
          </AccentButton>
          <p className="mt-3 text-xs text-muted-foreground">
            Comisión de plataforma 8–12%, descontada del payout. Anticipo: 35% del neto.
          </p>
        </Card>
      </div>
    </>
  );
}
