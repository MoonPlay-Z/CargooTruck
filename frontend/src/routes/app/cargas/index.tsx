import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Card } from "@/components/app/Field";
import { listShipments } from "@/lib/market.functions";
import { distanceKm } from "@/lib/geo";
import { SHIPMENT_STATUS_LABEL, labelOf } from "@/lib/labels";
import { usd } from "@/lib/mock";

export const Route = createFileRoute("/app/cargas/")({ component: Cargas });

function Cargas() {
  const list = useServerFn(listShipments);
  const query = useQuery({ queryKey: ["backend-shipments", "mine"], queryFn: () => list() });
  const userLocation = { lat: 10.1578, lng: -68.0061 };
  const sortedShipments = (query.data ?? []).slice().sort((a, b) => {
    const dA = distanceKm(userLocation, a.origin);
    const dB = distanceKm(userLocation, b.origin);
    return dA - dB;
  });

  return (
    <>
      <PageHeader
        eyebrow="Cargas y reservas"
        title="Mis cargas"
        actions={
          <Link
            to="/app/cargas/nueva"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
          >
            <Plus className="size-4" />
            Publicar carga
          </Link>
        }
      />
      {query.isLoading && <p className="text-sm text-muted-foreground">Consultando el backend…</p>}
      {query.isError && (
        <Card role="alert" className="text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : "No se pudieron cargar tus cargas."}
        </Card>
      )}
      {query.data?.length === 0 && (
        <Card className="text-sm text-muted-foreground">Aún no tienes cargas publicadas.</Card>
      )}
      <div className="grid gap-3">
        {sortedShipments.map((shipment) => (
          <Card key={shipment.id}>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <p className="font-semibold">
                  {shipment.originAddress ||
                    `${shipment.origin.lat.toFixed(4)}, ${shipment.origin.lng.toFixed(4)}`}{" "}
                  →{" "}
                  {shipment.destinationAddress ||
                    `${shipment.destination.lat.toFixed(4)}, ${shipment.destination.lng.toFixed(4)}`}
                </p>
                <p className="text-sm text-muted-foreground">
                  {shipment.productType ? `${shipment.productType} · ` : ""}
                  {shipment.cargoQuantity ? `${shipment.cargoQuantity} und · ` : ""}
                  {shipment.requiredBodyType} · {Number(shipment.weightKg).toLocaleString("es-VE")}{" "}
                  kg · {new Date(shipment.pickupWindowStart).toLocaleString("es-VE")}
                </p>
                <p className="text-xs text-muted-foreground">
                  Estado: {labelOf(SHIPMENT_STATUS_LABEL, shipment.status)} ·{" "}
                  {shipment.tripModality === "ROUND_TRIP" ? "Viaje Redondo" : "Solo Ida"}
                  {shipment.allowSharedSpace ? " · Comparte espacio restante" : ""}
                  {shipment.matchedTripId ? (
                    <>
                      {" · "}
                      <Link
                        to="/app/viajes/$tripId"
                        params={{ tripId: shipment.matchedTripId }}
                        className="underline"
                      >
                        Ver viaje {shipment.matchedTripId.slice(0, 8)}
                      </Link>
                    </>
                  ) : null}
                </p>
              </div>
              <p className="font-display text-lg font-semibold">
                {usd(Number(shipment.offeredPriceUsd))}
              </p>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
