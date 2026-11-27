import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, CheckCheck, Navigation, PackageCheck, Truck } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { Card, GhostButton, PrimaryButton } from "@/components/app/Field";
import {
  completeDriverReturnAutonomous,
  listDriverNotifications,
  markAllDriverNotificationsRead,
  markDriverNotificationRead,
} from "@/lib/notifications.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/notificaciones")({
  head: () => ({ meta: [{ title: "Notificaciones del chofer — CargooTruck" }] }),
  component: Notificaciones,
});

function Notificaciones() {
  const fetchList = useServerFn(listDriverNotifications);
  const markOne = useServerFn(markDriverNotificationRead);
  const markAll = useServerFn(markAllDriverNotificationsRead);
  const completeReturn = useServerFn(completeDriverReturnAutonomous);
  const queryClient = useQueryClient();
  const seenIds = useRef<Set<string>>(new Set());
  const [busyReturn, setBusyReturn] = useState(false);

  const query = useQuery({
    queryKey: ["driver-notifications"],
    queryFn: () => fetchList(),
    refetchInterval: 15_000,
  });

  // Disparar notificación nativa del teléfono cuando lleguen notificaciones nuevas sin leer
  useEffect(() => {
    const items = query.data ?? [];
    if (items.length === 0) return;

    const freshUnread = items.filter((n) => !n.isRead && !seenIds.current.has(n.id));
    for (const item of items) seenIds.current.add(item.id);

    if (
      freshUnread.length > 0 &&
      typeof window !== "undefined" &&
      "Notification" in window &&
      window.Notification.permission === "granted"
    ) {
      const latest = freshUnread[0]!;
      const title =
        latest.type === "RETURN_EMPTY"
          ? "Modo retorno disponible"
          : "Nueva carga disponible en tu ruta";
      const body =
        typeof latest.payload["message"] === "string"
          ? latest.payload["message"]
          : "Abre CargooTruck para ver los detalles.";
      new window.Notification(title, { body });
    }
  }, [query.data]);

  const notifications = query.data ?? [];
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkOne = async (id: string) => {
    await markOne({ data: { id } });
    await queryClient.invalidateQueries({ queryKey: ["driver-notifications"] });
  };

  const handleMarkAll = async () => {
    await markAll();
    await queryClient.invalidateQueries({ queryKey: ["driver-notifications"] });
    toast.success("Notificaciones marcadas como leídas");
  };

  const handleCompleteReturn = async () => {
    setBusyReturn(true);
    try {
      await completeReturn();
      toast.success("Regreso a base completado. Ahora estás en modo autónomo.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar tu estado.");
    } finally {
      setBusyReturn(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Alertas móviles del chofer"
        title={`Notificaciones (${unreadCount} sin leer)`}
        actions={
          <div className="flex flex-wrap gap-2">
            {unreadCount > 0 && (
              <GhostButton type="button" onClick={handleMarkAll}>
                <CheckCheck className="size-4" />
                Marcar todas leídas
              </GhostButton>
            )}
            <PrimaryButton type="button" disabled={busyReturn} onClick={handleCompleteReturn}>
              <Navigation className="size-4" />
              {busyReturn ? "Actualizando…" : "Completé regreso a base (Autónomo)"}
            </PrimaryButton>
          </div>
        }
      />

      {query.isLoading && (
        <p className="text-sm text-muted-foreground">Cargando notificaciones…</p>
      )}
      {query.isError && (
        <Card role="alert" className="text-sm text-destructive">
          {query.error instanceof Error
            ? query.error.message
            : "No se pudieron consultar las notificaciones."}
        </Card>
      )}

      {notifications.length === 0 && !query.isLoading ? (
        <Card className="text-sm text-muted-foreground">
          No tienes notificaciones todavía. Cuando completes una ruta o se publique una carga
          compatible con tu retorno, recibirás la alerta aquí y en tu teléfono.
        </Card>
      ) : (
        <div className="grid gap-3">
          {notifications.map((n) => {
            const msg =
              typeof n.payload["message"] === "string"
                ? n.payload["message"]
                : n.type === "RETURN_EMPTY"
                  ? "Ruta finalizada sin carga de retorno asignada."
                  : "Nueva solicitud de envío disponible.";
            const price =
              typeof n.payload["offeredPriceUsd"] === "string"
                ? n.payload["offeredPriceUsd"]
                : null;
            const weight =
              typeof n.payload["weightKg"] === "string" ? n.payload["weightKg"] : null;
            const bodyType =
              typeof n.payload["requiredBodyType"] === "string"
                ? n.payload["requiredBodyType"]
                : null;
            return (
              <Card
                key={n.id}
                className={cn(
                  "flex flex-col justify-between gap-3 sm:flex-row sm:items-center",
                  !n.isRead && "border-primary/50 bg-primary/5",
                )}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {n.type === "RETURN_EMPTY" ? (
                      <Truck className="size-4 text-amber-600" />
                    ) : (
                      <PackageCheck className="size-4 text-emerald-600" />
                    )}
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {n.type === "RETURN_EMPTY"
                        ? "Retorno vacío disponible"
                        : "Envío disponible"}
                    </span>
                    {!n.isRead && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground">
                        <Bell className="size-2.5" /> Nueva
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium">{msg}</p>
                  {(bodyType || weight || price) && (
                    <p className="text-xs text-muted-foreground">
                      {bodyType ? `${bodyType} · ` : ""}
                      {weight ? `${weight} kg · ` : ""}
                      {price ? `Oferta $${price} USD` : ""}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {new Date(n.createdAt).toLocaleString("es-VE")}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Link
                    to="/app/mercado"
                    className="rounded-xl border bg-card px-3 py-2 text-xs font-medium hover:bg-muted"
                  >
                    Ver en mercado
                  </Link>
                  {!n.isRead && (
                    <GhostButton type="button" onClick={() => handleMarkOne(n.id)}>
                      Marcar leída
                    </GhostButton>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
