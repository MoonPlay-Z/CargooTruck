import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Globe,
  Handshake,
  LocateFixed,
  MapPin,
  PackagePlus,
  PlusCircle,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { Card, Field, GhostButton, PrimaryButton, TextInput } from "@/components/app/Field";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { listShipments, type MarketShipment } from "@/lib/market.functions";
import {
  confirmBackhaulBooking,
  listTariffNegotiations,
  proposeTariffNegotiation,
  requestTripSharedSpace,
  respondTariffNegotiation,
} from "@/lib/backend.functions";
import { cityOf, useLegacyOperations } from "@/lib/live-data";
import { CITY_POS, distanceKm } from "@/lib/geo";
import { calculateSharedCargoQuote } from "@/lib/tariff";
import { usd } from "@/lib/mock";
import { useRole } from "@/lib/role";

export const Route = createFileRoute("/app/mercado")({
  head: () => ({ meta: [{ title: "Mercado de cargas — CargooTruck" }] }),
  component: Mercado,
});

const selectCls =
  "w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/20 appearance-none";

function pointLabel(point: MarketShipment["origin"]): string {
  return `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`;
}

function statusLabel(status: string): string {
  switch (status) {
    case "OPEN":
      return "Abierta";
    case "MATCHED":
      return "Con viaje compatible";
    case "COMPLETED":
      return "Completada";
    default:
      return status;
  }
}

function ShipmentCard({
  shipment,
  distanceFromMeKm,
  shipper,
  canAccept,
  canNegotiate,
  onAccept,
  onNegotiate,
}: {
  shipment: MarketShipment;
  distanceFromMeKm: number;
  shipper: boolean;
  canAccept: boolean;
  canNegotiate: boolean;
  onAccept: (shipment: MarketShipment) => void;
  onNegotiate: (shipment: MarketShipment) => void;
}) {
  return (
    <Card>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <p className="flex items-center gap-1 font-semibold">
            <MapPin className="size-4 shrink-0" />
            <span className="truncate">
              {shipment.originAddress || pointLabel(shipment.origin)} →{" "}
              {shipment.destinationAddress || pointLabel(shipment.destination)}
            </span>
          </p>
          {shipment.shipperName && (
            <p className="mt-0.5 text-xs font-medium text-foreground">
              Empresa emisora: {shipment.shipperName}
            </p>
          )}
          <p className="mt-1 text-sm text-muted-foreground">
            {shipment.productType ? `${shipment.productType} · ` : ""}
            {shipment.cargoQuantity ? `${shipment.cargoQuantity} und · ` : ""}
            {shipment.requiredBodyType} · {Number(shipment.weightKg).toLocaleString("es-VE")} kg
            {shipment.volumeM3 ? ` · ${shipment.volumeM3} m³` : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            A ~{Math.round(distanceFromMeKm).toLocaleString("es-VE")} km de tu ubicación · Recogida:{" "}
            {new Date(shipment.pickupWindowStart).toLocaleString("es-VE")} –{" "}
            {new Date(shipment.pickupWindowEnd).toLocaleString("es-VE")}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs">
            {statusLabel(shipment.status)}
          </span>
          <span className="ml-2 mt-2 inline-flex rounded-full border px-2 py-0.5 text-xs">
            {shipment.tripModality === "ROUND_TRIP" ? "Viaje Redondo" : "Solo Ida"}
          </span>
          {shipment.allowSharedSpace && (
            <span className="ml-2 mt-2 inline-flex rounded-full bg-accent/30 px-2 py-0.5 text-xs">
              Comparte espacio
            </span>
          )}
          {shipper && shipment.matchedTripId && (
            <p className="mt-2 text-xs">Viaje asociado: {shipment.matchedTripId}</p>
          )}
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="font-display text-xl font-semibold">
            {usd(Number(shipment.offeredPriceUsd))}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {canNegotiate && (shipment.status === "OPEN" || shipment.status === "MATCHED") && (
              <GhostButton className="py-1.5 text-xs" onClick={() => onNegotiate(shipment)}>
                <Handshake className="size-3.5" />
                Negociar tarifa
              </GhostButton>
            )}
            {canAccept && (shipment.status === "OPEN" || shipment.status === "MATCHED") && (
              <PrimaryButton className="py-1.5 text-xs" onClick={() => onAccept(shipment)}>
                <Check className="size-3.5" />
                Aceptar con mi viaje
              </PrimaryButton>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

function Mercado() {
  const queryClient = useQueryClient();
  const { role } = useRole();
  const shipper = role === "SHIPPER";
  const isCarrier = role === "OWNER" || role === "DRIVER";
  const canAccept = role === "OWNER";
  const canNegotiate = role === "SHIPPER" || isCarrier;
  const { trips, snapshot } = useLegacyOperations();

  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);
  const referencePoint =
    myPos ??
    snapshot?.vehicles.find((v) => v.location !== null)?.location ??
    snapshot?.trips[0]?.origin ??
    CITY_POS["Valencia"]!;

  const sharedTrips = (snapshot?.trips ?? [])
    .filter((t) => t.sharedSpaceEnabled)
    .slice()
    .sort((a, b) => distanceKm(referencePoint, a.origin) - distanceKm(referencePoint, b.origin));

  const availableTrips = trips.filter(
    (t) => t.status !== "DELIVERED" && t.status !== "CANCELLED_BY_INCIDENT",
  );

  const [selected, setSelected] = useState<MarketShipment | null>(null);
  const [tripId, setTripId] = useState("");
  const [mode, setMode] = useState<"UNIT_ASSIGNED" | "FLEET_POOL">("UNIT_ASSIGNED");

  const [negotiateTarget, setNegotiateTarget] = useState<MarketShipment | null>(null);
  const [offerUsd, setOfferUsd] = useState("");
  const [offerNote, setOfferNote] = useState("");

  const [sharedTripId, setSharedTripId] = useState<string | null>(null);
  const [sharedOriginAddr, setSharedOriginAddr] = useState("");
  const [sharedDestAddr, setSharedDestAddr] = useState("");
  const [sharedProduct, setSharedProduct] = useState("");
  const [sharedQty, setSharedQty] = useState("1");
  const [sharedWeight, setSharedWeight] = useState("");
  const [sharedPrice, setSharedPrice] = useState("");

  const list = useServerFn(listShipments);
  const confirmFn = useServerFn(confirmBackhaulBooking);
  const requestSharedFn = useServerFn(requestTripSharedSpace);
  const listNegsFn = useServerFn(listTariffNegotiations);
  const proposeNegFn = useServerFn(proposeTariffNegotiation);
  const respondNegFn = useServerFn(respondTariffNegotiation);

  const query = useQuery({
    queryKey: ["backend-shipments", shipper ? "mine" : "open"],
    queryFn: () => list(),
  });

  const negsQuery = useQuery({
    queryKey: ["shipment-negotiations", negotiateTarget?.id],
    queryFn: () => listNegsFn({ data: { shipmentRequestId: negotiateTarget!.id } }),
    enabled: Boolean(negotiateTarget?.id),
  });

  const sortedShipments = (query.data ?? [])
    .slice()
    .sort((a, b) => distanceKm(referencePoint, a.origin) - distanceKm(referencePoint, b.origin));

  const acceptMutation = useMutation({
    mutationFn: () => {
      if (!selected || !tripId) throw new Error("Selecciona un viaje compatible.");
      return confirmFn({
        data: {
          shipmentRequestId: selected.id,
          tripId,
          confirmationMode: mode,
        },
      });
    },
    onSuccess: (res) => {
      const pinInfo = res.receiverPin
        ? ` · PIN de entrega para el receptor: ${res.receiverPin}`
        : "";
      toast.success(
        `Carga aceptada · Reserva ${res.bookingId.slice(0, 8)} (${res.bookingStatus})${pinInfo}`,
        { duration: 12000 },
      );
      setSelected(null);
      setTripId("");
      void queryClient.invalidateQueries({ queryKey: ["backend-shipments"] });
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "No se pudo aceptar la carga.");
    },
  });

  const proposeMutation = useMutation({
    mutationFn: () => {
      if (!negotiateTarget) throw new Error("Selecciona una carga.");
      return proposeNegFn({
        data: {
          shipmentRequestId: negotiateTarget.id,
          proposedPriceUsd: Number(offerUsd).toFixed(2),
          ...(offerNote.trim() ? { note: offerNote.trim() } : {}),
        },
      });
    },
    onSuccess: () => {
      toast.success("Propuesta de tarifa enviada");
      setOfferNote("");
      void queryClient.invalidateQueries({
        queryKey: ["shipment-negotiations", negotiateTarget?.id],
      });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "No se pudo enviar la propuesta."),
  });

  const respondNegMutation = useMutation({
    mutationFn: (vars: { negotiationId: string; decision: "ACCEPTED" | "REJECTED" }) =>
      respondNegFn({ data: vars }),
    onSuccess: (res) => {
      toast.success(
        res.status === "ACCEPTED"
          ? `Tarifa aceptada (${res.updatedPriceUsd ? usd(Number(res.updatedPriceUsd)) : "actualizada"})`
          : "Propuesta rechazada",
      );
      void queryClient.invalidateQueries({
        queryKey: ["shipment-negotiations", negotiateTarget?.id],
      });
      void queryClient.invalidateQueries({ queryKey: ["backend-shipments"] });
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "No se pudo responder la propuesta."),
  });

  const sharedMutation = useMutation({
    mutationFn: () => {
      const target = sharedTrips.find((t) => t.id === sharedTripId);
      if (!target) throw new Error("Selecciona un viaje con espacio compartido.");
      return requestSharedFn({
        data: {
          tripId: target.id,
          origin: target.origin,
          destination: target.destination,
          ...(sharedOriginAddr.trim() ? { originAddress: sharedOriginAddr.trim() } : {}),
          ...(sharedDestAddr.trim() ? { destinationAddress: sharedDestAddr.trim() } : {}),
          productType: sharedProduct.trim(),
          quantity: Number(sharedQty || 1),
          weightKg: Number(sharedWeight || 0).toFixed(2),
          offeredPriceUsd: Number(sharedPrice || 0).toFixed(2),
        },
      });
    },
    onSuccess: () => {
      toast.success("Solicitud de espacio compartido enviada al transportista");
      setSharedTripId(null);
      setSharedOriginAddr("");
      setSharedDestAddr("");
      setSharedProduct("");
      setSharedQty("1");
      setSharedWeight("");
      setSharedPrice("");
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "No se pudo enviar la solicitud."),
  });

  const openModal = (shipment: MarketShipment) => {
    setSelected(shipment);
    setTripId(shipment.matchedTripId ?? availableTrips[0]?.id ?? "");
  };

  const openNegotiate = (shipment: MarketShipment) => {
    setNegotiateTarget(shipment);
    setOfferUsd(shipment.offeredPriceUsd);
    setOfferNote("");
  };

  const locateMe = () => {
    if (!("geolocation" in navigator)) {
      toast.error("Tu navegador no soporta GPS.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMyPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        toast.success("Ordenado de más cerca a más lejos desde tu GPS");
      },
      () => toast.error("No se pudo obtener tu ubicación actual."),
    );
  };

  return (
    <>
      <PageHeader
        eyebrow={shipper ? "Mis publicaciones" : "Oportunidades disponibles"}
        title="Mercado de cargas"
        actions={
          <div className="flex flex-wrap gap-2">
            <GhostButton type="button" onClick={locateMe}>
              <LocateFixed className="size-4" />
              Ordenar por mi GPS
            </GhostButton>
            {shipper && (
              <Link
                to="/app/cargas/nueva"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
              >
                <PlusCircle className="size-4" />
                Publicar carga
              </Link>
            )}
          </div>
        }
      />
      <p className="mb-5 text-sm text-muted-foreground">
        Ordenado de <strong>más cerca a más lejos</strong> desde{" "}
        {myPos ? "tu ubicación GPS" : cityOf(referencePoint)}. El enviador puede negociar la tarifa,
        y la aceptación final siempre depende del transportista o chofer freelancer.
      </p>
      {query.isLoading && <p className="text-sm text-muted-foreground">Consultando el backend…</p>}
      {query.isError && (
        <Card role="alert" className="text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : "No se pudieron cargar las cargas."}
        </Card>
      )}
      {sortedShipments.length === 0 && !query.isLoading && (
        <Card className="text-center text-sm text-muted-foreground">
          <Globe className="mx-auto mb-2 size-8" />
          {shipper ? "Aún no has publicado cargas." : "No hay cargas abiertas disponibles."}
        </Card>
      )}
      <div className="grid gap-3">
        {sortedShipments.map((shipment) => (
          <ShipmentCard
            key={shipment.id}
            shipment={shipment}
            distanceFromMeKm={distanceKm(referencePoint, shipment.origin)}
            shipper={shipper}
            canAccept={canAccept}
            canNegotiate={canNegotiate}
            onAccept={openModal}
            onNegotiate={openNegotiate}
          />
        ))}
      </div>

      {sharedTrips.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 font-display text-lg font-semibold">
            Espacio compartido disponible en ruta (más cerca primero)
          </h2>
          <div className="grid gap-3">
            {sharedTrips.map((t) => (
              <Card key={t.id}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">
                      {cityOf(t.origin)} → {cityOf(t.destination)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      A ~{Math.round(distanceKm(referencePoint, t.origin))} km · Disponible:{" "}
                      {t.sharedAvailableWeightKg ?? "—"} kg
                      {t.sharedAvailableVolumeM3 ? ` · ${t.sharedAvailableVolumeM3} m³` : ""} ·
                      Unidad {t.vehicleId ?? "Por asignar"}
                    </p>
                  </div>
                  {shipper && (
                    <PrimaryButton className="py-1.5 text-xs" onClick={() => setSharedTripId(t.id)}>
                      <PackagePlus className="size-3.5" />
                      Solicitar espacio en ruta
                    </PrimaryButton>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Dialog open={negotiateTarget !== null} onOpenChange={(o) => !o && setNegotiateTarget(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Negociación de tarifa</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Tarifa actual: <strong>{usd(Number(negotiateTarget?.offeredPriceUsd ?? 0))}</strong>. El
            enviador propone el precio; el transportista o chofer freelancer decide si lo acepta.
          </p>
          <div className="grid gap-3">
            <Field label="Proponer precio (USD)">
              <TextInput
                type="number"
                min="1"
                step="0.01"
                value={offerUsd}
                onChange={(e) => setOfferUsd(e.target.value)}
              />
            </Field>
            <Field label="Comentario (opcional)">
              <TextInput
                value={offerNote}
                onChange={(e) => setOfferNote(e.target.value)}
                placeholder="Ajuste por peajes, urgencia o volumen…"
              />
            </Field>
            <PrimaryButton
              type="button"
              disabled={proposeMutation.isPending || !offerUsd}
              onClick={() => proposeMutation.mutate()}
            >
              {proposeMutation.isPending ? "Enviando…" : "Enviar propuesta de precio"}
            </PrimaryButton>
          </div>
          {(negsQuery.data?.length ?? 0) > 0 && (
            <ul className="mt-2 max-h-48 space-y-2 overflow-auto border-t pt-3">
              {negsQuery.data?.map((n) => (
                <li key={n.id} className="rounded-xl border p-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {n.proposerRole === "SHIPPER" ? "Enviador" : "Transportista"}:{" "}
                      {usd(Number(n.proposedPriceUsd))}
                    </span>
                    <span className="text-muted-foreground">
                      {n.status === "PENDING"
                        ? "Pendiente"
                        : n.status === "ACCEPTED"
                          ? "Aceptada"
                          : "Rechazada"}
                    </span>
                  </div>
                  {n.note && <p className="mt-1 text-muted-foreground">{n.note}</p>}
                  {isCarrier && n.status === "PENDING" && (
                    <div className="mt-2 flex gap-2">
                      <PrimaryButton
                        type="button"
                        className="py-1 text-xs"
                        disabled={respondNegMutation.isPending}
                        onClick={() =>
                          respondNegMutation.mutate({
                            negotiationId: n.id,
                            decision: "ACCEPTED",
                          })
                        }
                      >
                        Aceptar precio
                      </PrimaryButton>
                      <GhostButton
                        type="button"
                        className="py-1 text-xs"
                        disabled={respondNegMutation.isPending}
                        onClick={() =>
                          respondNegMutation.mutate({
                            negotiationId: n.id,
                            decision: "REJECTED",
                          })
                        }
                      >
                        Rechazar
                      </GhostButton>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <GhostButton onClick={() => setNegotiateTarget(null)}>Cerrar</GhostButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={sharedTripId !== null} onOpenChange={(o) => !o && setSharedTripId(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">
              Solicitar espacio compartido en el compartimiento
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Dirección origen">
              <TextInput
                value={sharedOriginAddr}
                onChange={(e) => setSharedOriginAddr(e.target.value)}
                placeholder="Valencia, Edo. Carabobo"
              />
            </Field>
            <Field label="Dirección destino">
              <TextInput
                value={sharedDestAddr}
                onChange={(e) => setSharedDestAddr(e.target.value)}
                placeholder="Maracay / Caracas"
              />
            </Field>
            <Field label="Tipo de producto">
              <TextInput
                value={sharedProduct}
                onChange={(e) => setSharedProduct(e.target.value)}
                placeholder="Cajas de repuestos"
                required
              />
            </Field>
            <Field label="Cantidad (bultos / und)">
              <TextInput
                type="number"
                min="1"
                value={sharedQty}
                onChange={(e) => setSharedQty(e.target.value)}
                required
              />
            </Field>
            <Field label="Peso (kg)">
              <TextInput
                type="number"
                min="1"
                step="0.01"
                value={sharedWeight}
                onChange={(e) => setSharedWeight(e.target.value)}
                required
              />
            </Field>
            <Field label="Tarifa ofrecida (USD)">
              <TextInput
                type="number"
                min="1"
                step="0.01"
                value={sharedPrice}
                onChange={(e) => setSharedPrice(e.target.value)}
                required
              />
            </Field>
            {(() => {
              const target = sharedTrips.find((t) => t.id === sharedTripId);
              if (!target || Number(sharedWeight) <= 0) return null;
              const quote = calculateSharedCargoQuote({
                distanceKm: distanceKm(target.origin, target.destination),
                requestedWeightKg: Number(sharedWeight),
                referenceCapacityKg: Number(target.sharedAvailableWeightKg ?? 10000),
              });
              return (
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 p-2.5 text-xs">
                  <span>
                    Tabulador compartido: <strong>{usd(quote.suggestedUsd)}</strong> (
                    {quote.occupancyPct}% del compartimiento + 10% consolidación)
                  </span>
                  <GhostButton
                    type="button"
                    className="px-2.5 py-1 text-xs"
                    onClick={() => setSharedPrice(String(quote.suggestedUsd))}
                  >
                    Aplicar
                  </GhostButton>
                </div>
              );
            })()}
          </div>
          <DialogFooter>
            <GhostButton onClick={() => setSharedTripId(null)}>Cancelar</GhostButton>
            <PrimaryButton
              disabled={
                sharedMutation.isPending || !sharedProduct.trim() || !sharedWeight || !sharedPrice
              }
              onClick={() => sharedMutation.mutate()}
            >
              {sharedMutation.isPending ? "Enviando…" : "Enviar solicitud"}
            </PrimaryButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={selected !== null} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Aceptar carga con tu viaje</DialogTitle>
          </DialogHeader>
          {availableTrips.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No tienes viajes activos o de retorno.{" "}
              <Link to="/app/viajes/nuevo" className="underline">
                Crea un viaje primero
              </Link>
              .
            </p>
          ) : (
            <div className="grid gap-4">
              <Field label="Viaje compatible">
                <select
                  className={selectCls}
                  value={tripId}
                  onChange={(e) => setTripId(e.target.value)}
                >
                  {availableTrips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.origin} → {t.destination} · {t.plate} ({t.status})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Modo de confirmación">
                <select
                  className={selectCls}
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "UNIT_ASSIGNED" | "FLEET_POOL")}
                >
                  <option value="UNIT_ASSIGNED">Unidad ya asignada</option>
                  <option value="FLEET_POOL">Flota disponible — 30 min para asignar</option>
                </select>
              </Field>
            </div>
          )}
          <DialogFooter>
            <GhostButton onClick={() => setSelected(null)}>Cancelar</GhostButton>
            <PrimaryButton
              disabled={acceptMutation.isPending || !tripId}
              onClick={() => acceptMutation.mutate()}
            >
              {acceptMutation.isPending ? "Confirmando…" : "Confirmar reserva"}
            </PrimaryButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
