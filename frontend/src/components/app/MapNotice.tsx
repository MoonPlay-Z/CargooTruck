import { Copy, ExternalLink, MapPinOff, Navigation, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { googleMapsDirectionsUrl, googleMapsPointUrl } from "@/lib/geo";
import type { LatLngLiteral } from "./google-maps.types";

/** Botón para abrir o enviar la ruta/ubicación en Google Maps en el móvil. */
export function GoogleMapsMobileLink({
  origin,
  destination,
  point,
  label = "Enviar a Google Maps móvil",
  className,
}: {
  origin?: LatLngLiteral | null;
  destination?: LatLngLiteral | null;
  point?: LatLngLiteral | null;
  label?: string;
  className?: string;
}) {
  const url =
    origin && destination
      ? googleMapsDirectionsUrl(origin, destination)
      : point
        ? googleMapsPointUrl(point)
        : destination
          ? googleMapsPointUrl(destination)
          : null;

  if (!url) return null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Enlace de Google Maps copiado para enviar al móvil");
    } catch {
      toast.error("No se pudo copiar el enlace");
    }
  };

  return (
    <div className={cn("inline-flex flex-wrap items-center gap-2", className)}>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-accent"
      >
        <Navigation className="size-3.5" />
        {label}
        <ExternalLink className="size-3 opacity-60" />
      </a>
      <button
        type="button"
        onClick={copyLink}
        title="Copiar enlace de Google Maps para enviar por WhatsApp/SMS"
        className="inline-flex items-center gap-1 rounded-lg border bg-card px-2.5 py-1.5 text-xs text-muted-foreground transition hover:bg-accent hover:text-foreground"
      >
        <Copy className="size-3.5" />
        Copiar enlace
      </button>
    </div>
  );
}

/** Aviso discreto cuando Google Maps se degrada a OpenStreetMap. */
export function MapNotice({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "z-[500] flex items-start gap-2 rounded-lg border bg-card/95 p-2 text-xs shadow-sm backdrop-blur",
        className,
      )}
    >
      <MapPinOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Google Maps no disponible · usando OpenStreetMap</p>
        <p className="mt-0.5 leading-relaxed text-muted-foreground">{message}</p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border bg-card px-2 py-1 font-medium hover:bg-accent"
      >
        <RotateCw className="size-3" />
        Reintentar
      </button>
    </div>
  );
}
