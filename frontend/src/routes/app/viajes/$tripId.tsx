import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState, type ChangeEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Camera, Check, Pause, Play, Upload, Wallet } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { RouteMap } from "@/components/app/RouteMap";
import { DriverQrCard } from "@/components/app/DriverQrCard";
import { GoogleMapsMobileLink } from "@/components/app/MapNotice";
import {
  AccentButton,
  Card,
  Field,
  GhostButton,
  PrimaryButton,
  SelectInput,
} from "@/components/app/Field";
import { kg, usd } from "@/lib/mock";
import { STOP_CODE_LABEL, THREAT_LEVEL_LABEL, labelOf } from "@/lib/labels";
import { useLegacyOperations } from "@/lib/live-data";
import { moneyBreakdown } from "@/lib/money";
import { verifyPhotoFileMetadata } from "@/lib/photo-metadata";
import {
  completeDeliveryWithPod,
  listTripSharedSpaceRequests,
  reportSecurityThreat,
  reportTripStop,
  respondTripSharedSpace,
  resumeTripFromPause,
  setTripSharedSpace,
} from "@/lib/backend.functions";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/app/viajes/$tripId")({
  head: () => ({ meta: [{ title: "Viaje — CargooTruck" }] }),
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

const STOP_CODES = [
  "REFUELING",
  "MEAL_BREAK",
  "MANDATORY_REST",
  "MINOR_MECHANICAL",
  "CHECKPOINT_INSPECTION",
  "OTHER",
] as const;

const THREAT_LEVELS = [
  "SUSPICIOUS_ACTIVITY",
  "ROBBERY_ATTEMPT",
  "ROBBERY_IN_PROGRESS",
  "ATTACK_CRITICAL",
] as const;

function TripDetail() {
  const { tripId } = Route.useParams();
  const queryClient = useQueryClient();
  const { trips, alerts, snapshot, isLoading, error } = useLegacyOperations();
  const trip = trips.find((t) => t.id === tripId);
  const rawTrip = snapshot?.trips.find((t) => t.id === tripId);
  const [dialog, setDialog] = useState<null | "stop" | "threat" | "deliver">(null);
  const [stopCode, setStopCode] = useState<(typeof STOP_CODES)[number]>("REFUELING");
  const [threatLevel, setThreatLevel] =
    useState<(typeof THREAT_LEVELS)[number]>("SUSPICIOUS_ACTIVITY");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [receiverPin, setReceiverPin] = useState("");
  const [receiverName, setReceiverName] = useState("");
  const [receiverPhotoName, setReceiverPhotoName] = useState<string | null>(null);
  const [receiverPhotoPreview, setReceiverPhotoPreview] = useState<string | null>(null);
  const [receiverPhotoCapturedAt, setReceiverPhotoCapturedAt] = useState<Date | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const activeBooking = snapshot?.bookings.find((b) => b.tripId === tripId);
  const rawShipment = rawTrip?.shipmentRequestId
    ? snapshot?.shipments.find((s) => s.id === rawTrip.shipmentRequestId)
    : undefined;

  const [sharedEnabled, setSharedEnabled] = useState(false);
  const [sharedWeightKg, setSharedWeightKg] = useState("2000");
  const [sharedVolumeM3, setSharedVolumeM3] = useState("8");
  const listSharedFn = useServerFn(listTripSharedSpaceRequests);
  const setSharedFn = useServerFn(setTripSharedSpace);
  const respondSharedFn = useServerFn(respondTripSharedSpace);

  const sharedReqsQuery = useQuery({
    queryKey: ["shared-space-requests", tripId],
    queryFn: () => listSharedFn({ data: { tripId } }),
    enabled: Boolean(tripId && rawTrip),
  });

  const setSharedMutation = useMutation({
    mutationFn: () =>
      setSharedFn({
        data: {
          tripId,
          enabled: sharedEnabled,
          ...(sharedWeightKg ? { availableWeightKg: Number(sharedWeightKg).toFixed(2) } : {}),
          ...(sharedVolumeM3 ? { availableVolumeM3: Number(sharedVolumeM3).toFixed(2) } : {}),
        },
      }),
    onSuccess: () => {
      toast.success(
        sharedEnabled
          ? "Espacio restante publicado para empresas en ruta"
          : "Espacio compartido desactivado",
      );
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el espacio."),
  });

  const respondSharedMutation = useMutation({
    mutationFn: (vars: { requestId: string; decision: "ACCEPTED" | "REJECTED" }) =>
      respondSharedFn({ data: vars }),
    onSuccess: (res) => {
      toast.success(
        res.status === "ACCEPTED"
          ? "Solicitud de espacio compartido aceptada"
          : "Solicitud rechazada",
      );
      void queryClient.invalidateQueries({ queryKey: ["shared-space-requests", tripId] });
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "No se pudo responder la solicitud."),
  });

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const check = await verifyPhotoFileMetadata(file);
    if (!check.ok) {
      setReceiverPhotoName(null);
      setReceiverPhotoPreview(null);
      setReceiverPhotoCapturedAt(null);
      setPhotoError(check.reason);
      toast.error(check.reason);
      return;
    }
    setPhotoError(null);
    setReceiverPhotoName(file.name);
    setReceiverPhotoCapturedAt(check.capturedAt);
    setReceiverPhotoPreview(URL.createObjectURL(file));
    toast.success(`Foto verificada (${check.capturedAt.toLocaleTimeString("es-VE")})`);
  };
  const stopped =
    trip?.status === "PAUSED_ROUTINE" ||
    trip?.status === "PAUSED_INCIDENT" ||
    trip?.status === "STOPPED";
  const m = moneyBreakdown(trip?.price ?? 0);
  const current = TIMELINE.indexOf(stopped ? "IN_TRANSIT" : (trip?.status ?? ""));
  const tripAlerts = trip ? alerts.filter((a) => a.trip === trip.id) : [];

  const stopFn = useServerFn(reportTripStop);
  const resumeFn = useServerFn(resumeTripFromPause);
  const threatFn = useServerFn(reportSecurityThreat);
  const completeFn = useServerFn(completeDeliveryWithPod);

  const fallbackPoint = coords ?? rawTrip?.origin ?? { lat: 10.162, lng: -68.0077 };

  const stopMutation = useMutation({
    mutationFn: () =>
      stopFn({
        data: { tripId, code: stopCode, location: fallbackPoint },
      }),
    onSuccess: () => {
      toast.success("Parada reportada");
      setDialog(null);
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo reportar."),
  });

  const resumeMutation = useMutation({
    mutationFn: () => resumeFn({ data: { tripId } }),
    onSuccess: () => {
      toast.success("Viaje reanudado");
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo reanudar."),
  });

  const threatMutation = useMutation({
    mutationFn: () =>
      threatFn({
        data: {
          tripId,
          level: threatLevel,
          lat: fallbackPoint.lat,
          lng: fallbackPoint.lng,
          silentMode: threatLevel === "ROBBERY_IN_PROGRESS" || threatLevel === "ATTACK_CRITICAL",
        },
      }),
    onSuccess: () => {
      toast.success("Alerta registrada");
      setDialog(null);
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "No se pudo reportar."),
  });

  const deliverMutation = useMutation({
    mutationFn: () => {
      if (!activeBooking) throw new Error("No hay reserva activa asociada a este viaje.");
      if (receiverName.trim().length < 2) throw new Error("Ingresa el nombre del receptor.");
      if (!receiverPhotoName) throw new Error("Captura o adjunta la foto del receptor.");
      if (!/^[0-9]{6}$/.test(receiverPin.trim())) {
        throw new Error("El PIN de entrega debe tener 6 dígitos.");
      }
      if (!coords) {
        throw new Error(
          "Debes capturar la ubicación en tiempo real antes de completar la entrega.",
        );
      }
      return completeFn({
        data: {
          bookingId: activeBooking.id,
          signedGuideS3Url: `pod://${tripId}/guide.jpg`,
          receiverPin: receiverPin.trim(),
          receiverName: receiverName.trim(),
          receiverPhotoUrl: `pod://${tripId}/${receiverPhotoName}`,
          deliveryLat: coords.lat,
          deliveryLng: coords.lng,
        },
      });
    },
    onSuccess: (res) => {
      const modeMsg =
        res.returnMode === "ROUND_TRIP_CONTRACTED"
          ? "Escenario A: continúa el retorno contratado (EN_RUTA_RETORNO)."
          : "Escenario B: Modo Retorno Disponible activado (DISPONIBLE_RETORNO).";
      toast.success(`Entrega completada · ${modeMsg}`);
      setDialog(null);
      setReceiverPin("");
      setReceiverName("");
      setReceiverPhotoName(null);
      setReceiverPhotoPreview(null);
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "No se pudo completar la entrega."),
  });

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
          <div className="flex flex-wrap items-center gap-2">
            {rawTrip && (
              <GoogleMapsMobileLink
                origin={rawTrip.origin}
                destination={rawTrip.destination}
                label="Enviar ruta a Google Maps móvil"
              />
            )}
            <GhostButton onClick={() => setDialog("threat")} className="text-destructive">
              <AlertTriangle className="size-4" />
              Reportar amenaza
            </GhostButton>
          </div>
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
                <AccentButton
                  disabled={resumeMutation.isPending}
                  onClick={() => resumeMutation.mutate()}
                >
                  <Play className="size-4" />
                  {resumeMutation.isPending ? "Reanudando…" : "Reanudar viaje"}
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
              <PrimaryButton
                onClick={() => {
                  setDialog("deliver");
                  if ("geolocation" in navigator) {
                    navigator.geolocation.getCurrentPosition(
                      (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
                      () => undefined,
                    );
                  }
                }}
              >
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
              <Row k="Empresa emisora" v={rawShipment?.shipperName ?? "—"} />
              <Row k="Dirección origen" v={rawShipment?.originAddress ?? trip.origin} />
              <Row k="Dirección destino" v={rawShipment?.destinationAddress ?? trip.destination} />
              <Row k="Tipo de producto" v={rawShipment?.productType ?? trip.cargo} />
              <Row
                k="Cantidad"
                v={rawShipment?.cargoQuantity ? `${rawShipment.cargoQuantity} und` : "—"}
              />
              <Row k="Peso" v={kg(trip.weight)} />
            </dl>
          </Card>
          <Card>
            <h2 className="font-display text-lg font-semibold">
              Compartimiento restante (Espacio compartido)
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Comparte el espacio libre para que otras empresas envíen en la misma ruta.
            </p>
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={sharedEnabled || Boolean(rawTrip?.sharedSpaceEnabled)}
                onChange={(e) => setSharedEnabled(e.target.checked)}
                className="size-4 accent-primary"
              />
              <span>Compartir espacio restante en este viaje</span>
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Field label="Peso libre (kg)">
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={sharedWeightKg}
                  onChange={(e) => setSharedWeightKg(e.target.value)}
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm"
                />
              </Field>
              <Field label="Volumen libre (m³)">
                <input
                  type="number"
                  min="0.1"
                  step="0.01"
                  value={sharedVolumeM3}
                  onChange={(e) => setSharedVolumeM3(e.target.value)}
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm"
                />
              </Field>
            </div>
            <GhostButton
              type="button"
              className="mt-3 w-full"
              disabled={setSharedMutation.isPending}
              onClick={() => setSharedMutation.mutate()}
            >
              {setSharedMutation.isPending ? "Guardando…" : "Actualizar espacio compartido"}
            </GhostButton>
            {(sharedReqsQuery.data?.length ?? 0) > 0 && (
              <ul className="mt-4 space-y-2 border-t pt-3">
                {sharedReqsQuery.data?.map((req) => (
                  <li key={req.id} className="rounded-xl border p-2.5 text-xs">
                    <p className="font-semibold">
                      {req.shipperName ?? req.shipperId} · {req.productType}
                    </p>
                    <p className="text-muted-foreground">
                      {req.originAddress ?? "En ruta"} → {req.destinationAddress ?? "Destino"} ·{" "}
                      {req.quantity} und · {req.weightKg} kg · {usd(Number(req.offeredPriceUsd))}
                    </p>
                    {req.status === "PENDING" ? (
                      <div className="mt-2 flex gap-2">
                        <PrimaryButton
                          type="button"
                          className="py-1 text-xs"
                          disabled={respondSharedMutation.isPending}
                          onClick={() =>
                            respondSharedMutation.mutate({
                              requestId: req.id,
                              decision: "ACCEPTED",
                            })
                          }
                        >
                          Aceptar
                        </PrimaryButton>
                        <GhostButton
                          type="button"
                          className="py-1 text-xs"
                          disabled={respondSharedMutation.isPending}
                          onClick={() =>
                            respondSharedMutation.mutate({
                              requestId: req.id,
                              decision: "REJECTED",
                            })
                          }
                        >
                          Rechazar
                        </GhostButton>
                      </div>
                    ) : (
                      <span className="mt-1 inline-block font-medium">
                        {req.status === "ACCEPTED" ? "Aceptada" : "Rechazada"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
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
                <select
                  className="w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/20 appearance-none"
                  value={stopCode}
                  onChange={(e) => setStopCode(e.target.value as (typeof STOP_CODES)[number])}
                >
                  {STOP_CODES.map((code) => (
                    <option key={code} value={code}>
                      {labelOf(STOP_CODE_LABEL, code)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {dialog === "threat" && (
              <Field label="Nivel">
                <select
                  className="w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/20 appearance-none"
                  value={threatLevel}
                  onChange={(e) => setThreatLevel(e.target.value as (typeof THREAT_LEVELS)[number])}
                >
                  {THREAT_LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {labelOf(THREAT_LEVEL_LABEL, level)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {dialog === "deliver" && (
              <div className="grid gap-3">
                <Field label="Nombre del receptor">
                  <input
                    type="text"
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    placeholder="Nombre de quien recibe"
                    className="w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm"
                    required
                  />
                </Field>
                <Field
                  label="Foto del receptor"
                  hint="Toma la foto con la cámara del teléfono o súbela desde galería"
                >
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <GhostButton
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="justify-center"
                    >
                      <Camera className="size-4" />
                      Tomar foto con teléfono
                    </GhostButton>
                    <GhostButton
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="justify-center"
                    >
                      <Upload className="size-4" />
                      Elegir de galería
                    </GhostButton>
                  </div>
                  {photoError && <p className="mt-1.5 text-xs text-destructive">{photoError}</p>}
                  {receiverPhotoName && (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Foto verificada: {receiverPhotoName}
                      {receiverPhotoCapturedAt
                        ? ` · Tomada ${receiverPhotoCapturedAt.toLocaleString("es-VE")}`
                        : ""}
                    </p>
                  )}
                  {receiverPhotoPreview && (
                    <img
                      src={receiverPhotoPreview}
                      alt="Foto del receptor"
                      className="mt-2 h-28 w-full rounded-lg border object-cover"
                    />
                  )}
                </Field>
                <Field
                  label="PIN de entrega"
                  hint="6 dígitos proporcionados por la empresa receptora"
                >
                  <input
                    inputMode="numeric"
                    maxLength={6}
                    type="password"
                    value={receiverPin}
                    onChange={(e) => setReceiverPin(e.target.value)}
                    className="w-full rounded-xl border bg-card px-4 py-3 text-center font-mono text-2xl tracking-[0.5em]"
                    required
                  />
                </Field>
                <p className="text-xs text-muted-foreground">
                  Ubicación en tiempo real:{" "}
                  {coords
                    ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)} (capturada)`
                    : "Pendiente — pulsa el botón inferior para capturar GPS"}
                </p>
              </div>
            )}
            <GhostButton
              type="button"
              onClick={() => {
                if (!("geolocation" in navigator)) {
                  toast.error("Este navegador no tiene GPS disponible.");
                  return;
                }
                navigator.geolocation.getCurrentPosition(
                  (pos) => {
                    setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                    toast.success("Ubicación GPS capturada");
                  },
                  () => toast.error("No se pudo obtener la ubicación actual."),
                );
              }}
            >
              Usar ubicación actual ({fallbackPoint.lat.toFixed(4)}, {fallbackPoint.lng.toFixed(4)})
            </GhostButton>
          </div>
          <DialogFooter>
            <GhostButton onClick={() => setDialog(null)}>Cancelar</GhostButton>
            <PrimaryButton
              disabled={
                stopMutation.isPending || threatMutation.isPending || deliverMutation.isPending
              }
              onClick={() => {
                if (dialog === "stop") {
                  stopMutation.mutate();
                } else if (dialog === "threat") {
                  threatMutation.mutate();
                } else {
                  deliverMutation.mutate();
                }
              }}
            >
              {stopMutation.isPending || threatMutation.isPending || deliverMutation.isPending
                ? "Enviando…"
                : "Confirmar"}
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
