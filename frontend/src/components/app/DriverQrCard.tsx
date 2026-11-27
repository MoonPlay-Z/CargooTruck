import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, ExternalLink, QrCode, Smartphone } from "lucide-react";
import { Card } from "@/components/app/Field";
import { driverLoginUrl, driverUrl, isLoopbackUrl, publicAppUrl } from "@/lib/public-url";
import { cn } from "@/lib/utils";

/**
 * QR para que el chofer abra su pantalla en el teléfono. El destino se calcula
 * en el cliente porque necesita el origen real (o `VITE_PUBLIC_APP_URL`).
 */
export function DriverQrCard({
  tripId,
  mode = "gps",
  className,
}: {
  tripId?: string;
  mode?: "gps" | "login";
  className?: string;
}) {
  const [base, setBase] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => setBase(publicAppUrl()), []);

  const url = base ? (mode === "login" ? driverLoginUrl(base) : driverUrl(base, tripId)) : null;
  const loopback = url !== null && isLoopbackUrl(url);

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card className={cn("p-5", className)}>
      <div className="flex items-center gap-2">
        <QrCode className="size-5" />
        <h2 className="font-display text-lg font-semibold">
          {mode === "login" ? "Login para chofer en teléfono" : "Acceso del chofer"}
        </h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {mode === "login"
          ? "Escanea con la cámara del teléfono para abrir el inicio de sesión de chofer."
          : `Escanea con la cámara del teléfono para abrir ${tripId ? "este viaje" : "el modo ruta GPS"}.`}
      </p>

      <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div className="shrink-0 rounded-xl border bg-white p-3">
          {url ? (
            <QRCodeSVG value={url} size={152} level="M" bgColor="#ffffff" fgColor="#0f172a" />
          ) : (
            <div className="size-[152px] animate-pulse rounded-lg bg-muted" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <p className="break-all font-mono text-xs text-muted-foreground">
            {url ?? "Preparando enlace…"}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copy}
              disabled={!url}
              className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-50"
            >
              <Copy className="size-3.5" />
              {copied ? "Copiado" : "Copiar enlace"}
            </button>
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
              >
                <ExternalLink className="size-3.5" />
                Abrir
              </a>
            )}
          </div>
          {loopback && (
            <p className="rounded-lg bg-amber-500/10 p-2 text-xs text-amber-900 dark:text-amber-200">
              Este enlace apunta a <code>localhost</code> y un teléfono no podrá abrirlo. Define{" "}
              <code>VITE_PUBLIC_APP_URL</code> con la IP de la red o el dominio público y expón el
              puerto 5173 (<code>FRONTEND_BIND=0.0.0.0</code>).
            </p>
          )}
        </div>
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Smartphone className="size-3.5" />
        {mode === "login"
          ? "Al iniciar sesión en tu teléfono entrarás directo al modo ruta GPS."
          : "El chofer deberá iniciar sesión; el enlace lo devolverá a esta pantalla."}
      </p>
    </Card>
  );
}
