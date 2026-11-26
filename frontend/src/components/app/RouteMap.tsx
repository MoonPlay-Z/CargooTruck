import { cn } from "@/lib/utils";

/** Mapa esquemático del corredor (sustituir por proveedor de mapas). */
export function RouteMap({
  progress = 50,
  className,
  compact,
}: {
  progress?: number;
  className?: string;
  compact?: boolean;
}) {
  const path = "M 40 220 C 120 200, 140 90, 240 110 S 380 60, 460 40";
  return (
    <div
      className={cn("relative overflow-hidden rounded-xl bg-primary grid-bg", className)}
      style={{ backgroundSize: "28px 28px" }}
    >
      <div className="absolute inset-0 bg-primary/85" />
      <svg
        viewBox="0 0 500 260"
        className="relative h-full w-full"
        preserveAspectRatio="xMidYMid slice"
      >
        <path
          d={path}
          fill="none"
          stroke="var(--color-sidebar-border)"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path
          d={path}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="4"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${progress} 100`}
        />
        <circle cx="40" cy="220" r="7" fill="var(--color-primary-foreground)" />
        <circle cx="460" cy="40" r="7" fill="none" stroke="var(--color-accent)" strokeWidth="3" />
      </svg>
      {!compact && (
        <div className="absolute bottom-3 left-3 rounded-lg bg-card/95 px-3 py-1.5 text-xs font-medium text-card-foreground">
          {progress}% del corredor
        </div>
      )}
    </div>
  );
}
