import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Check, Minus, Package, Plus, Scale } from "lucide-react";
import { toast } from "sonner";
import { kg } from "@/lib/mock";
import { useLegacyOperations } from "@/lib/live-data";
import { updateReturnPreferences } from "@/lib/backend.functions";
import {
  PALLET_M3,
  SPACE_LEVELS,
  freeCapacity,
  maxPallets,
  pctFromPallets,
  pctFromSlots,
  pctFromVolume,
} from "@/lib/space";
import { cn } from "@/lib/utils";

const Truck3D = lazy(() => import("@/components/app/Truck3D"));

export const Route = createFileRoute("/app/espacio")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Espacio libre — CargooTruck" },
      {
        name: "description",
        content: "Indica cuánto espacio queda en tu camión para recibir carga compartida.",
      },
    ],
  }),
  component: Espacio,
});

type Mode = "rapido" | "m3" | "paletas" | "cajas";
const SLOTS = 24;
const MODES: [Mode, string][] = [
  ["rapido", "Rápido"],
  ["m3", "m³ / CBM"],
  ["paletas", "Paletas"],
  ["cajas", "Cajas"],
];

function Espacio() {
  const { vehicles } = useLegacyOperations();
  const truck = vehicles[0] ?? { plate: "SIN-UNIDAD", volume: 40, weight: 15000 };
  const [free, setFree] = useState(50);
  const [saved, setSaved] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>("rapido");
  const [acceptsExtendedDetours, setAcceptsExtendedDetours] = useState(false);
  const [maxDetourKm, setMaxDetourKm] = useState("30");
  const prefsFn = useServerFn(updateReturnPreferences);
  const prefsMutation = useMutation({
    mutationFn: () =>
      prefsFn({
        data: {
          acceptsExtendedDetours,
          maxDetourKm: Number(maxDetourKm || 30).toFixed(2),
        },
      }),
    onSuccess: () => toast.success("Preferencias de retorno guardadas en el backend"),
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "No se pudieron guardar las preferencias."),
  });
  const [m3, setM3] = useState("");
  const [pallets, setPallets] = useState(0);
  const [slots, setSlots] = useState<boolean[]>(() =>
    Array.from({ length: SLOTS }, (_, i) => i < SLOTS / 2),
  );
  const update = (pct: number) => {
    setFree(pct);
    setSaved(null);
  };
  const pMax = maxPallets(truck.volume);
  const cap = freeCapacity(free, truck.volume, truck.weight);
  const level = SPACE_LEVELS.find((l) => l.free === free);
  return (
    <div className="mx-auto max-w-xl">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Carga compartida · {truck.plate}
      </p>
      <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight sm:text-3xl">
        ¿Cuánto espacio te queda?
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Toca la opción que más se parezca. No tiene que ser exacto.
      </p>

      <div className="relative mt-5 aspect-[4/3] overflow-hidden rounded-2xl border bg-muted">
        <Suspense
          fallback={
            <div className="grid h-full place-items-center text-sm text-muted-foreground">
              Cargando camión…
            </div>
          }
        >
          <Truck3D freePct={free} />
        </Suspense>
        <div className="absolute left-3 top-3 rounded-xl bg-card/90 px-3 py-2 shadow-sm backdrop-blur">
          <p className="text-xs text-muted-foreground">Espacio libre</p>
          <p className="font-display text-2xl font-semibold">{free}%</p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-4 gap-1 rounded-2xl border bg-card p-1">
        {MODES.map(([k, l]) => (
          <button
            key={k}
            onClick={() => {
              setMode(k);
              if (k === "m3" && m3) update(pctFromVolume(Number(m3) || 0, truck.volume));
              if (k === "paletas") update(pctFromPallets(pallets, truck.volume));
              if (k === "cajas") update(pctFromSlots(slots.filter((v) => !v).length, SLOTS));
            }}
            className={cn(
              "rounded-xl py-2.5 text-sm font-medium",
              mode === k ? "bg-primary text-primary-foreground" : "text-muted-foreground",
            )}
          >
            {l}
          </button>
        ))}
      </div>

      {mode === "rapido" && (
        <>
          <div className="mt-4 grid grid-cols-5 gap-2">
            {SPACE_LEVELS.map((l) => (
              <button
                key={l.free}
                onClick={() => update(l.free)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-2xl border bg-card p-2 py-3 text-xs font-medium transition active:scale-95",
                  free === l.free && "border-primary bg-primary text-primary-foreground",
                )}
              >
                <span className="flex h-8 w-6 flex-col-reverse overflow-hidden rounded border-2 border-current">
                  <span
                    className="w-full bg-current opacity-80"
                    style={{ height: `${100 - l.free}%` }}
                  />
                </span>
                {l.label}
              </button>
            ))}
          </div>
          {level && <p className="mt-2 text-center text-sm text-muted-foreground">{level.hint}</p>}
        </>
      )}

      {mode === "m3" && (
        <div className="mt-4 rounded-2xl border bg-card p-4">
          <label className="text-sm font-medium" htmlFor="m3">
            ¿Cuántos metros cúbicos (m³ o CBM) te quedan libres?
          </label>
          <div className="mt-3 flex items-center gap-2">
            <input
              id="m3"
              type="number"
              inputMode="decimal"
              min={0}
              max={truck.volume}
              step="0.5"
              value={m3}
              placeholder="Ej: 20"
              onChange={(e) => {
                setM3(e.target.value);
                update(pctFromVolume(Number(e.target.value) || 0, truck.volume));
              }}
              className="w-full rounded-xl border bg-background px-4 py-3 text-2xl font-semibold outline-hidden focus:ring-3 focus:ring-ring/25"
            />
            <span className="font-display text-xl">m³</span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Tu vagón tiene {truck.volume} m³ en total. CBM y m³ son lo mismo.
          </p>
        </div>
      )}

      {mode === "paletas" && (
        <div className="mt-4 rounded-2xl border bg-card p-4 text-center">
          <p className="text-sm font-medium">¿Cuántas paletas caben todavía?</p>
          <div className="mt-3 flex items-center justify-center gap-4">
            <button
              aria-label="Quitar paleta"
              onClick={() => {
                const n = Math.max(0, pallets - 1);
                setPallets(n);
                update(pctFromPallets(n, truck.volume));
              }}
              className="grid size-14 place-items-center rounded-2xl border bg-background active:scale-95"
            >
              <Minus className="size-6" />
            </button>
            <span className="w-20 font-display text-5xl font-semibold">{pallets}</span>
            <button
              aria-label="Agregar paleta"
              onClick={() => {
                const n = Math.min(pMax, pallets + 1);
                setPallets(n);
                update(pctFromPallets(n, truck.volume));
              }}
              className="grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground active:scale-95"
            >
              <Plus className="size-6" />
            </button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Paleta normal: 1,2 × 1,0 m y hasta 1,5 m de alto (≈{" "}
            {String(PALLET_M3).replace(".", ",")} m³). En tu vagón caben hasta {pMax}.
          </p>
        </div>
      )}

      {mode === "cajas" && (
        <div className="mt-4 rounded-2xl border bg-card p-4">
          <p className="text-sm font-medium">Toca los cuadros para marcar dónde ya hay carga</p>
          <p className="text-xs text-muted-foreground">
            Así se ve tu vagón desde arriba. Café = ocupado, blanco = libre.
          </p>
          <div className="mt-3 flex items-stretch gap-2">
            <div className="grid flex-1 grid-cols-6 gap-1.5">
              {slots.map((full, i) => (
                <button
                  key={i}
                  aria-label={full ? "Ocupado" : "Libre"}
                  onClick={() => {
                    const next = slots.map((v, j) => (j === i ? !v : v));
                    setSlots(next);
                    update(pctFromSlots(next.filter((v) => !v).length, SLOTS));
                  }}
                  className={cn(
                    "aspect-square rounded-lg border-2 transition active:scale-90",
                    full ? "border-transparent bg-cargo" : "border-dashed bg-background",
                  )}
                />
              ))}
            </div>
            <div className="grid w-10 place-items-center rounded-lg bg-accent text-[10px] font-semibold text-accent-foreground [writing-mode:vertical-rl]">
              CABINA
            </div>
          </div>
          <div className="mt-3 flex gap-2 text-xs">
            <button
              className="rounded-lg border px-3 py-1.5"
              onClick={() => {
                setSlots(Array(SLOTS).fill(false));
                update(100);
              }}
            >
              Todo libre
            </button>
            <button
              className="rounded-lg border px-3 py-1.5"
              onClick={() => {
                setSlots(Array(SLOTS).fill(true));
                update(0);
              }}
            >
              Todo lleno
            </button>
          </div>
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border bg-card p-4">
          <Package className="size-5" />
          <p className="mt-2 text-xs text-muted-foreground">Caben aprox.</p>
          <p className="font-display text-xl font-semibold">{cap.volume} m³</p>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <Scale className="size-5" />
          <p className="mt-2 text-xs text-muted-foreground">Peso aprox.</p>
          <p className="font-display text-xl font-semibold">{kg(cap.weight)}</p>
        </div>
      </div>

      <button
        onClick={() => setSaved(free)}
        disabled={saved === free}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-accent py-4 text-base font-semibold text-accent-foreground transition active:scale-[0.98] disabled:opacity-70"
      >
        {saved === free ? (
          <>
            <Check className="size-5" />
            Listo, guardado
          </>
        ) : (
          "Guardar espacio libre"
        )}
      </button>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        {saved === free
          ? free > 0
            ? "Te avisaremos si sale una carga que cabe en tu camión por tu ruta."
            : "No te ofreceremos más carga en este viaje."
          : "Las empresas verán este espacio para enviarte carga por tu ruta."}
      </p>

      <div className="mt-6 rounded-2xl border bg-card p-5">
        <p className="font-display text-base font-semibold">
          Expansión de ruta (Retorno inteligente)
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Al completar un viaje Solo Ida pasas a DISPONIBLE_RETORNO con prioridad hacia tu base.
        </p>
        <label className="mt-4 flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={acceptsExtendedDetours}
            onChange={(e) => setAcceptsExtendedDetours(e.target.checked)}
            className="size-4 accent-primary"
          />
          <span>Aceptar desvíos o rutas extendidas fuera de mi corredor habitual</span>
        </label>
        <div className="mt-3 flex items-center gap-3">
          <label className="text-xs text-muted-foreground" htmlFor="detour-km">
            Radio de desvío máx. (km):
          </label>
          <input
            id="detour-km"
            type="number"
            min="0"
            max="500"
            value={maxDetourKm}
            onChange={(e) => setMaxDetourKm(e.target.value)}
            className="w-24 rounded-lg border bg-background px-2.5 py-1.5 text-sm"
          />
          <button
            type="button"
            disabled={prefsMutation.isPending}
            onClick={() => prefsMutation.mutate()}
            className="ml-auto rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground"
          >
            {prefsMutation.isPending ? "Guardando…" : "Guardar preferencia"}
          </button>
        </div>
      </div>
    </div>
  );
}
