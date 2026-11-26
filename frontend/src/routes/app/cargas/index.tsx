import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Card } from "@/components/app/Field";
import { listShipments } from "@/lib/market.functions";
import { usd } from "@/lib/mock";

export const Route = createFileRoute("/app/cargas/")({ component: Cargas });

function Cargas() {
  const list = useServerFn(listShipments);
  const query = useQuery({ queryKey: ["backend-shipments", "mine"], queryFn: () => list() });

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
        {query.data?.map((shipment) => (
          <Card key={shipment.id}>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <p className="font-semibold">
                  {shipment.origin.lat.toFixed(4)}, {shipment.origin.lng.toFixed(4)} →{" "}
                  {shipment.destination.lat.toFixed(4)}, {shipment.destination.lng.toFixed(4)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {shipment.requiredBodyType} · {Number(shipment.weightKg).toLocaleString("es-VE")}{" "}
                  kg · {new Date(shipment.pickupWindowStart).toLocaleString("es-VE")}
                </p>
                <p className="text-xs text-muted-foreground">
                  Estado: {shipment.status}
                  {shipment.matchedTripId ? ` · Viaje ${shipment.matchedTripId}` : ""}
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
