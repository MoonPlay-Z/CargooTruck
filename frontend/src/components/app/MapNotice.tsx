import { MapPinOff, RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";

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
