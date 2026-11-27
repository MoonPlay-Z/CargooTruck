import { useEffect, useState } from "react";
import { Bell, Camera, MapPin, ShieldCheck } from "lucide-react";
import { PrimaryButton } from "@/components/app/Field";

const STORAGE_KEY = "cargootruck_app_permissions_v1";

export function PermissionsGateModal() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        setOpen(true);
      }
    } catch {
      setOpen(false);
    }
  }, []);

  if (!open) return null;

  const handleAccept = async () => {
    setBusy(true);
    try {
      if (typeof window !== "undefined" && "Notification" in window) {
        if (window.Notification.permission === "default") {
          await window.Notification.requestPermission().catch(() => undefined);
        }
      }
      if (typeof navigator !== "undefined" && "geolocation" in navigator) {
        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            () => resolve(),
            () => resolve(),
            { timeout: 4000 },
          );
        });
      }
    } finally {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ accepted: true, acceptedAt: new Date().toISOString() }),
        );
      } catch {
        // Ignorar si storage está bloqueado
      }
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="permissions-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-2xl">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground">
            <ShieldCheck className="size-5" />
          </span>
          <div>
            <h2 id="permissions-modal-title" className="font-display text-lg font-semibold">
              Permisos necesarios de la app
            </h2>
            <p className="text-xs text-muted-foreground">
              Solo se solicitarán una vez y quedarán guardados en este dispositivo.
            </p>
          </div>
        </div>

        <ul className="mt-5 space-y-3 text-sm">
          <li className="flex items-start gap-3 rounded-xl border p-3">
            <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="font-medium">Ubicación GPS</p>
              <p className="text-xs text-muted-foreground">
                Necesaria para rutas en vivo, geocercas de entrega y rastreo de flota.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 rounded-xl border p-3">
            <Bell className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="font-medium">Notificaciones en el teléfono</p>
              <p className="text-xs text-muted-foreground">
                Alertas inmediatas de cargas disponibles en tu retorno, viajes y seguridad.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 rounded-xl border p-3">
            <Camera className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="font-medium">Cámara y archivos</p>
              <p className="text-xs text-muted-foreground">
                Para fotografiar guías firmadas (POD) y documentos KYC cuando sea requerido.
              </p>
            </div>
          </li>
        </ul>

        <PrimaryButton
          type="button"
          className="mt-5 w-full"
          disabled={busy}
          onClick={handleAccept}
        >
          {busy ? "Guardando permisos…" : "Aceptar y guardar permisos"}
        </PrimaryButton>
      </div>
    </div>
  );
}
