import { cn } from "@/lib/utils";

const MAP: Record<string, [string, string]> = {
  IN_TRANSIT: ["En tránsito", "bg-info/15 text-info"],
  EN_ROUTE_TO_PICKUP: ["Hacia carga", "bg-info/15 text-info"],
  AT_PICKUP_LOADING: ["Cargando en origen", "bg-info/15 text-info"],
  PAUSED_ROUTINE: ["Parada de rutina", "bg-warning/25 text-foreground"],
  PAUSED_INCIDENT: ["Parada por incidente", "bg-warning/25 text-foreground"],
  AT_DELIVERY_UNLOADING: ["Descargando en destino", "bg-info/15 text-info"],
  SECURITY_ALERT: ["Alerta de seguridad", "bg-destructive text-destructive-foreground"],
  CANCELLED_BY_INCIDENT: ["Cancelado por incidente", "bg-destructive/15 text-destructive"],
  BUSCANDO_CARGA: ["Buscando carga", "bg-success/15 text-success"],
  EN_RUTA_IDA: ["En ruta (ida)", "bg-info/15 text-info"],
  DISPONIBLE_RETORNO: ["Disponible para retorno", "bg-accent/40 text-accent-foreground"],
  EN_RUTA_RETORNO: ["En ruta (retorno)", "bg-info/15 text-info"],
  INACTIVE: ["Inactivo", "bg-muted text-muted-foreground"],
  REFUNDED: ["Reembolsado", "bg-muted text-muted-foreground"],
  STOPPED: ["Detenido", "bg-warning/25 text-foreground"],
  DELIVERED: ["Entregado", "bg-success/15 text-success"],
  OPEN: ["Abierta", "bg-accent/40 text-accent-foreground"],
  MATCHED: ["Emparejada", "bg-info/15 text-info"],
  IN_PROGRESS: ["En curso", "bg-info/15 text-info"],
  COMPLETED: ["Completada", "bg-success/15 text-success"],
  CANCELLED: ["Cancelada", "bg-muted text-muted-foreground"],
  CONFIRMED: ["Confirmada", "bg-success/15 text-success"],
  PENDING_ASSIGNMENT: ["Por asignar", "bg-warning/25 text-foreground"],
  HELD: ["Retenido", "bg-muted text-foreground"],
  ADVANCE_RELEASED: ["Anticipo liberado", "bg-accent/40 text-accent-foreground"],
  RELEASED: ["Liberado", "bg-success/15 text-success"],
  DISPUTED_FROZEN: ["En disputa", "bg-destructive/15 text-destructive"],
  SECURITY_FROZEN: ["Congelado", "bg-destructive/15 text-destructive"],
  VERIFIED: ["Verificado", "bg-success/15 text-success"],
  APPROVED: ["Aprobado", "bg-success/15 text-success"],
  PENDING_VERIFICATION: ["Pendiente", "bg-warning/25 text-foreground"],
  PENDING_REVIEW: ["En revisión", "bg-warning/25 text-foreground"],
  REJECTED: ["Rechazado", "bg-destructive/15 text-destructive"],
  AVAILABLE_IDLE: ["Disponible", "bg-success/15 text-success"],
  AVAILABLE: ["Disponible", "bg-success/15 text-success"],
  ASSIGNED: ["Asignado", "bg-info/15 text-info"],
  ON_TRIP: ["En viaje", "bg-info/15 text-info"],
  MANDATORY_REST: ["Descanso", "bg-warning/25 text-foreground"],
  MAINTENANCE: ["Mantenimiento", "bg-muted text-muted-foreground"],
  OUT_OF_SERVICE: ["Fuera de servicio", "bg-muted text-muted-foreground"],
  CRITICAL: ["Crítica", "bg-destructive text-destructive-foreground"],
  HIGH: ["Alta", "bg-destructive/15 text-destructive"],
  MEDIUM: ["Media", "bg-warning/25 text-foreground"],
  PENDING_INVITE: ["Invitación enviada", "bg-warning/25 text-foreground"],
  LOW: ["Baja", "bg-muted text-muted-foreground"],
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const [label, cls] = MAP[status] ?? [status, "bg-muted text-muted-foreground"];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        cls,
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
