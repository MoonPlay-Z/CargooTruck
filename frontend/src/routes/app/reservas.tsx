import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Card, PrimaryButton } from "@/components/app/Field";
import { usd } from "@/lib/mock";
import { useLegacyOperations } from "@/lib/live-data";
import { confirmBackhaulBooking } from "@/lib/backend.functions";
import { useRole } from "@/lib/role";

export const Route = createFileRoute("/app/reservas")({ component: Reservas });

function Reservas() {
  const queryClient = useQueryClient();
  const { role } = useRole();
  const shipper = role === "SHIPPER";
  const { bookings, snapshot } = useLegacyOperations();
  const confirmFn = useServerFn(confirmBackhaulBooking);

  const confirmMutation = useMutation({
    mutationFn: (vars: { shipmentRequestId: string; tripId: string }) =>
      confirmFn({
        data: {
          shipmentRequestId: vars.shipmentRequestId,
          tripId: vars.tripId,
          confirmationMode: "UNIT_ASSIGNED",
        },
      }),
    onSuccess: () => {
      toast.success("Reserva confirmada en el backend");
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "No se pudo confirmar la reserva.");
    },
  });

  return (
    <>
      <PageHeader
        eyebrow={shipper ? "Emisor y receptor" : "Operación"}
        title={shipper ? "Solicitudes aceptadas y entregas" : "Reservas"}
      />
      {shipper && (
        <Card className="mb-5 text-sm">
          <p className="font-semibold">Confirmación de entrega mediante PIN (POD)</p>
          <p className="mt-1 text-muted-foreground">
            Toda carga se confirma por solicitud y aceptación. Si la empresa receptora{" "}
            <strong>no usa el sistema</strong>, compártele fuera de plataforma (WhatsApp, correo o
            teléfono) el <strong>PIN de 6 dígitos</strong> generado al confirmar la reserva; el
            receptor deberá dictárselo al chofer junto con su nombre, foto y ubicación en tiempo
            real para cerrar la entrega.
          </p>
        </Card>
      )}
      {bookings.length === 0 && (
        <p className="text-sm text-muted-foreground">No hay reservas registradas en el backend.</p>
      )}
      <div className="grid gap-4">
        {bookings.map((b) => {
          const raw = snapshot?.bookings.find((x) => x.id === b.id);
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
              <StatusBadge status={b.status} />
              {b.status === "PENDING_ASSIGNMENT" && raw ? (
                <PrimaryButton
                  disabled={confirmMutation.isPending}
                  onClick={() => {
                    if (
                      !confirm(
                        `¿Confirmar la reserva ${b.id} por ${usd(b.price)}? El pago quedará en escrow.`,
                      )
                    ) {
                      return;
                    }
                    confirmMutation.mutate({
                      shipmentRequestId: raw.shipmentRequestId,
                      tripId: raw.tripId,
                    });
                  }}
                >
                  {confirmMutation.isPending ? "Confirmando…" : "Confirmar"}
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
