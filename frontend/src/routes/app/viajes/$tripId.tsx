import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Pause, Play, Wallet } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { RouteMap } from "@/components/app/RouteMap";
import { DriverQrCard } from "@/components/app/DriverQrCard";
import {
  AccentButton,
  Card,
  Field,
  GhostButton,
  PrimaryButton,
  SelectInput,
} from "@/components/app/Field";
import { kg, usd } from "@/lib/mock";
import { useLegacyOperations } from "@/lib/live-data";
import { moneyBreakdown } from "@/lib/money";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/app/viajes/$tripId")({
  head: () => ({ meta: [{ title: "Viaje — Sin Retorno Vacío" }] }),
  component: TripDetail,
});

const TIMELINE = ["CONFIRMED", "EN_ROUTE_TO_PICKUP", "LOADING", "IN_TRANSIT", "DELIVERED"];
const TL_LABEL: Record<string, string> = {
  CONFIRMED: "Confirmado",
  EN_ROUTE_TO_PICKUP: "Hacia carga",
  LOADING: "Cargando",
  IN_TRANSIT: "En tránsito",
  DELIVERED: "Entregado",
};

function TripDetail() {
  const { tripId } = Route.useParams();
  const { trips, alerts, isLoading, error } = useLegacyOperations();
  const trip = trips.find((t) => t.id === tripId);
  const [dialog, setDialog] = useState<null | "stop" | "threat" | "deliver">(null);
  const [stoppedOverride, setStoppedOverride] = useState<boolean | null>(null);
  const stopped = stoppedOverride ?? trip?.status === "STOPPED";
  const m = moneyBreakdown(trip?.price ?? 0);
  const current = TIMELINE.indexOf(
    trip?.status === "STOPPED" ? "IN_TRANSIT" : (trip?.status ?? ""),
  );
  const tripAlerts = trip ? alerts.filter((a) => a.trip === trip.id) : [];

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Consultando el viaje en el backend…</p>;
  }
  if (error) {
    return (
      <Card role="alert" className="text-sm text-destructive">
        {error}
      </Card>
    );
  }
  if (!trip) {
    return (
      <p className="text-muted-foreground">
        Este viaje no existe.{" "}
        <Link to="/app/viajes" className="underline">
          Ver viajes
        </Link>
      </p>
    );
  }

  return (
    <>
      <Link
        to="/app/viajes"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Viajes
      </Link>
      <PageHeader
        eyebrow={`${trip.id} · ${trip.plate}`}
        title={`${trip.origin} → ${trip.destination}`}
        actions={
          <>
            <GhostButton onClick={() => setDialog("threat")} className="text-destructive">
              <AlertTriangle className="size-4" />
              Reportar amenaza
            </GhostButton>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="flex flex-col gap-6">
          <RouteMap progress={trip.progress} className="h-72" />
          <Card>
            <h2 className="font-display text-lg font-semibold">Cronología</h2>
            <ol className="mt-5 grid grid-cols-5 gap-2">
              {TIMELINE.map((s, i) => (
                <li key={s}>
                  <div
                    className={`h-1.5 rounded-full ${i <= current ? "bg-primary" : "bg-muted"}`}
                  />
                  <p
                    className={`mt-2 text-xs ${i <= current ? "font-medium" : "text-muted-foreground"}`}
                  >
                    {TL_LABEL[s]}
                  </p>
                </li>
              ))}
            </ol>
            <div className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <Info k="ETA original" v={trip.eta} />
              <Info k="ETA ajustada" v={trip.etaAdj ?? trip.eta} />
              <Info k="Último heartbeat" v="hace 40 s" />
              <Info k="Backhaul" v={trip.backhaul ? "Confirmado" : "—"} />
            </div>
          </Card>
          <Card>
            <h2 className="font-display text-lg font-semibold">Acciones del viaje</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {stopped ? (
                <AccentButton onClick={() => setStoppedOverride(false)}>
                  <Play className="size-4" />
                  Reanudar viaje
                </AccentButton>
              ) : (
                <GhostButton onClick={() => setDialog("stop")}>
                  <Pause className="size-4" />
                  Reportar parada
                </GhostButton>
              )}
              <GhostButton>
                <Wallet className="size-4" />
                Liberar anticipo
              </GhostButton>
              <PrimaryButton onClick={() => setDialog("deliver")}>
                <Check className="size-4" />
                Completar entrega
              </PrimaryButton>
            </div>
            {stopped && (
              <p className="mt-3 text-sm text-muted-foreground">
                Viaje detenido. Reanuda cuando la parada termine.
              </p>
            )}
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Estado</h2>
              <StatusBadge status={stopped ? "STOPPED" : trip.status} />
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <Row k="Chofer" v={trip.driver} />
              <Row k="Unidad" v={trip.plate} />
              <Row k="Carga" v={trip.cargo} />
              <Row k="Peso" v={kg(trip.weight)} />
            </dl>
          </Card>
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Escrow</h2>
              <StatusBadge status={trip.escrow} />
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <Row k="Precio bruto" v={usd(m.gross)} />
              <Row k="Comisión (10%)" v={`− ${usd(m.commission)}`} />
              <Row k="Payout neto" v={usd(m.net)} bold />
              <Row k="Anticipo (35%)" v={usd(m.advance)} />
            </dl>
          </Card>
          <Card>
            <h2 className="font-display text-lg font-semibold">Anomalías</h2>
            {tripAlerts.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Sin anomalías abiertas.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {tripAlerts.map((a) => (
                  <li key={a.id} className="flex gap-3 text-sm">
                    <StatusBadge status={a.level} />
                    <span className="min-w-0">{a.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <DriverQrCard tripId={trip.id} />
        </div>
      </div>

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">
              {dialog === "stop"
                ? "Reportar parada"
                : dialog === "threat"
                  ? "Reportar amenaza"
                  : "Completar entrega"}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {dialog === "stop" && (
              <Field label="Motivo">
                <SelectInput
                  options={[
                    "COMBUSTIBLE",
                    "ALIMENTACION",
                    "DESCANSO",
                    "FALLA_MECANICA",
                    "ALCABALA",
                    "OTRO",
                  ]}
                />
              </Field>
            )}
            {dialog === "threat" && (
              <Field label="Nivel">
                <SelectInput options={["BAJO", "MEDIO", "ALTO", "CRITICO"]} />
              </Field>
            )}
            {dialog === "deliver" && (
              <Field label="PIN de entrega" hint="6 dígitos que entrega el receptor">
                <input
                  inputMode="numeric"
                  maxLength={6}
                  type="password"
                  className="rounded-xl border bg-card px-4 py-3 text-center font-mono text-2xl tracking-[0.5em]"
                />
              </Field>
            )}
            <GhostButton>Usar ubicación actual</GhostButton>
          </div>
          <DialogFooter>
            <GhostButton onClick={() => setDialog(null)}>Cancelar</GhostButton>
            <PrimaryButton
              onClick={() => {
                if (dialog === "stop") setStoppedOverride(true);
                setDialog(null);
              }}
            >
              Confirmar
            </PrimaryButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
const Info = ({ k, v }: { k: string; v: string }) => (
  <div>
    <p className="text-xs text-muted-foreground">{k}</p>
    <p className="mt-0.5 font-mono font-medium">{v}</p>
  </div>
);
const Row = ({ k, v, bold }: { k: string; v: string; bold?: boolean }) => (
  <div className="flex justify-between gap-4">
    <dt className="text-muted-foreground">{k}</dt>
    <dd className={bold ? "font-semibold" : ""}>{v}</dd>
  </div>
);
