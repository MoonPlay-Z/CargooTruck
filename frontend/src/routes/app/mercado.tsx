import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Globe, MapPin, PlusCircle } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Card } from "@/components/app/Field";
import { listShipments, type MarketShipment } from "@/lib/market.functions";
import { usd } from "@/lib/mock";
import { useRole } from "@/lib/role";

export const Route = createFileRoute("/app/mercado")({
  head: () => ({ meta: [{ title: "Mercado de cargas — Sin Retorno Vacío" }] }),
  component: Mercado,
});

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

function ShipmentCard({ shipment, shipper }: { shipment: MarketShipment; shipper: boolean }) {
  return (
    <Card>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <p className="flex items-center gap-1 font-semibold">
            <MapPin className="size-4 shrink-0" />
            <span className="truncate">
              {pointLabel(shipment.origin)} → {pointLabel(shipment.destination)}
            </span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {shipment.requiredBodyType} · {Number(shipment.weightKg).toLocaleString("es-VE")} kg
            {shipment.volumeM3 ? ` · ${shipment.volumeM3} m³` : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            Recogida: {new Date(shipment.pickupWindowStart).toLocaleString("es-VE")} –{" "}
            {new Date(shipment.pickupWindowEnd).toLocaleString("es-VE")}
          </p>
          <span className="mt-2 inline-flex rounded-full bg-muted px-2 py-0.5 text-xs">
            {statusLabel(shipment.status)}
          </span>
          {shipper && shipment.matchedTripId && (
            <p className="mt-2 text-xs">Viaje asociado: {shipment.matchedTripId}</p>
          )}
        </div>
        <p className="font-display text-xl font-semibold">
          {usd(Number(shipment.offeredPriceUsd))}
        </p>
      </div>
    </Card>
  );
}

function Mercado() {
  const { role } = useRole();
  const shipper = role === "SHIPPER";
  const list = useServerFn(listShipments);
  const query = useQuery({
    queryKey: ["backend-shipments", shipper ? "mine" : "open"],
    queryFn: () => list(),
  });

  return (
    <>
      <PageHeader
        eyebrow={shipper ? "Mis publicaciones" : "Oportunidades disponibles"}
        title="Mercado de cargas"
        actions={
          shipper ? (
            <Link
              to="/app/cargas/nueva"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
            >
              <PlusCircle className="size-4" />
              Publicar carga
            </Link>
          ) : undefined
        }
      />
      {!shipper && (
        <p className="mb-5 text-sm text-muted-foreground">
          Las cargas abiertas vienen directamente del backend. El emparejamiento con viajes se
          ejecuta automáticamente; no se envían postulaciones ficticias.
        </p>
      )}
      {query.isLoading && <p className="text-sm text-muted-foreground">Consultando el backend…</p>}
      {query.isError && (
        <Card role="alert" className="text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : "No se pudieron cargar las cargas."}
        </Card>
      )}
      {query.data?.length === 0 && (
        <Card className="text-center text-sm text-muted-foreground">
          <Globe className="mx-auto mb-2 size-8" />
          {shipper ? "Aún no has publicado cargas." : "No hay cargas abiertas disponibles."}
        </Card>
      )}
      <div className="grid gap-3">
        {query.data?.map((shipment) => (
          <ShipmentCard key={shipment.id} shipment={shipment} shipper={shipper} />
        ))}
      </div>
    </>
  );
}
