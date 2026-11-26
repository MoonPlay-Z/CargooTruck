import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowDown, ArrowUp, MapPin, Plus, Trash2, Truck, Check, Undo2 } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import {
  Card,
  Field,
  GhostButton,
  PrimaryButton,
  SelectInput,
  TextInput,
} from "@/components/app/Field";
import { CITIES, matches, type Request, type ReturnTruck, type Stop } from "@/lib/routes";
import { usd } from "@/lib/mock";
import { cityOf, useLegacyOperations } from "@/lib/live-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/rutas")({
  head: () => ({
    meta: [
      { title: "Rutas multipunto y retornos — Sin Retorno Vacío" },
      {
        name: "description",
        content:
          "Crea rutas con varias entregas y asigna cargas a camiones que regresan por la misma ruta.",
      },
      { property: "og:title", content: "Rutas multipunto y retornos" },
      {
        property: "og:description",
        content: "Varias entregas por viaje y cargas para el camino de regreso.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Rutas,
});

function Rutas() {
  const [tab, setTab] = useState<"ruta" | "retorno">("ruta");
  return (
    <>
      <PageHeader eyebrow="Viajes" title="Rutas multipunto y retornos" />
      <div className="mb-6 inline-flex rounded-xl border bg-card p-1">
        {(
          [
            ["ruta", "Crear ruta con varias paradas"],
            ["retorno", "Cargas para el regreso"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn(
              "rounded-lg px-4 py-2 text-sm font-medium",
              tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground",
            )}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === "ruta" ? <Builder /> : <Backhaul />}
    </>
  );
}

function Builder() {
  const [stops, setStops] = useState<Stop[]>([
    { city: "Valencia", kind: "PICKUP", note: "Almacén central" },
    { city: "San Carlos", kind: "DROP", note: "Cliente A" },
    { city: "Barquisimeto", kind: "DROP", note: "Cliente B" },
  ]);
  const [city, setCity] = useState(CITIES[0] ?? "");
  const [kind, setKind] = useState<Stop["kind"]>("DROP");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const move = (i: number, d: -1 | 1) =>
    setStops((s) => {
      const n = [...s];
      const a = n[i],
        b = n[i + d];
      if (!a || !b) return s;
      n[i] = b;
      n[i + d] = a;
      return n;
    });
  const drops = stops.filter((s) => s.kind === "DROP").length;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <Card>
        <h2 className="font-display text-lg font-semibold">Paradas en orden</h2>
        <p className="text-sm text-muted-foreground">
          Recoge una vez y entrega en varios destinos. Usa las flechas para cambiar el orden.
        </p>
        <ol className="mt-4 grid gap-2">
          {stops.map((s, i) => (
            <li
              key={i}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border p-3"
            >
              <span
                className={cn(
                  "grid size-8 place-items-center rounded-full text-sm font-semibold",
                  s.kind === "PICKUP"
                    ? "bg-primary text-primary-foreground"
                    : "bg-accent text-accent-foreground",
                )}
              >
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate font-medium">{s.city}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {s.kind === "PICKUP" ? "Recoger" : "Entregar"}
                  {s.note ? ` · ${s.note}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  aria-label="Subir"
                  onClick={() => move(i, -1)}
                  className="rounded-lg p-2 hover:bg-muted"
                >
                  <ArrowUp className="size-4" />
                </button>
                <button
                  aria-label="Bajar"
                  onClick={() => move(i, 1)}
                  className="rounded-lg p-2 hover:bg-muted"
                >
                  <ArrowDown className="size-4" />
                </button>
                <button
                  aria-label="Quitar"
                  onClick={() => setStops((x) => x.filter((_, j) => j !== i))}
                  className="rounded-lg p-2 text-destructive hover:bg-muted"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ol>
        <form
          className="mt-4 grid gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setStops((s) => [...s, { city, kind, ...(note ? { note } : {}) }]);
            setNote("");
            setSaved(false);
          }}
        >
          <Field label="Ciudad">
            <SelectInput value={city} onChange={(e) => setCity(e.target.value)} options={CITIES} />
          </Field>
          <Field label="Tipo">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as Stop["kind"])}
              className="w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm"
            >
              <option value="DROP">Entregar</option>
              <option value="PICKUP">Recoger</option>
            </select>
          </Field>
          <Field label="Referencia">
            <TextInput
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Cliente / dirección"
            />
          </Field>
          <PrimaryButton type="submit">
            <Plus className="size-4" />
            Añadir
          </PrimaryButton>
        </form>
      </Card>
      <Card>
        <h2 className="font-display text-lg font-semibold">Resumen</h2>
        <div className="mt-4 flex flex-wrap items-center gap-1 text-sm">
          {stops.map((s, i) => (
            <span key={i} className="inline-flex items-center gap-1">
              <MapPin className="size-3.5 text-muted-foreground" />
              {s.city}
              {i < stops.length - 1 && <span className="mx-1 text-muted-foreground">→</span>}
            </span>
          ))}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl border p-3">
            <dt className="text-muted-foreground">Paradas</dt>
            <dd className="font-display text-2xl font-semibold">{stops.length}</dd>
          </div>
          <div className="rounded-xl border p-3">
            <dt className="text-muted-foreground">Entregas</dt>
            <dd className="font-display text-2xl font-semibold">{drops}</dd>
          </div>
        </dl>
        {stops[0]?.kind !== "PICKUP" && (
          <p className="mt-3 text-sm text-destructive">La primera parada debe ser de recogida.</p>
        )}
        <PrimaryButton
          className="mt-4 w-full"
          disabled={stops.length < 2 || stops[0]?.kind !== "PICKUP"}
          onClick={() => setSaved(true)}
        >
          Guardar ruta
        </PrimaryButton>
        {saved && (
          <p className="mt-3 flex items-center gap-2 text-sm">
            <Check className="size-4" />
            Ruta preparada. El guardado definitivo requiere el endpoint de rutas multipunto.
          </p>
        )}
      </Card>
    </div>
  );
}

function Backhaul() {
  const { snapshot, isLoading, error } = useLegacyOperations();
  const [assigned, setAssigned] = useState<Record<string, string>>({});
  const vehiclesByPlate = new Map((snapshot?.vehicles ?? []).map((v) => [v.plate, v]));
  const returnTrucks: ReturnTruck[] = (snapshot?.trips ?? [])
    .filter((t) => t.status !== "DELIVERED" && t.vehicleId)
    .map((t) => {
      const vehicle = vehiclesByPlate.get(t.vehicleId!);
      return {
        id: t.id,
        plate: t.vehicleId!,
        driver: t.driverId ?? "—",
        path: [cityOf(t.origin), cityOf(t.destination)],
        freeKg: Number(vehicle?.maxWeightKg ?? 0),
        freeM3: Number(vehicle?.maxVolumeM3 ?? 0),
      };
    });
  const openRequests: Request[] = (snapshot?.shipments ?? [])
    .filter((s) => s.status === "OPEN")
    .map((s) => ({
      id: s.id,
      shipper: snapshot?.companyRif ?? "—",
      from: cityOf(s.origin),
      to: cityOf(s.destination),
      kg: Number(s.weightKg),
      m3: 0,
      price: Number(s.offeredPriceUsd),
    }));
  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Consultando retornos y cargas…</p>;
  }
  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }
  if (returnTrucks.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No hay viajes de retorno activos registrados en el backend.
      </p>
    );
  }
  return (
    <div className="grid gap-6">
      {returnTrucks.map((t) => {
        const mine = openRequests.filter((r) => assigned[r.id] === t.id);
        const usedKg = mine.reduce((a, r) => a + r.kg, 0),
          usedM3 = mine.reduce((a, r) => a + r.m3, 0);
        const left = { ...t, freeKg: t.freeKg - usedKg, freeM3: t.freeM3 - usedM3 };
        const candidates = openRequests.filter((r) => !assigned[r.id] && matches(left, r));
        return (
          <Card key={t.id}>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 sm:flex sm:items-center sm:justify-between">
              <span className="grid size-10 place-items-center rounded-xl bg-accent">
                <Truck className="size-5" />
              </span>
              <div className="min-w-0 sm:flex-1">
                <p className="truncate font-medium">
                  {t.plate} · {t.driver}{" "}
                  <span className="text-muted-foreground">({t.id}, de regreso)</span>
                </p>
                <p className="truncate text-sm text-muted-foreground">{t.path.join(" → ")}</p>
              </div>
              <p className="col-span-2 text-sm font-medium">
                Libre: {left.freeKg.toLocaleString("es-VE")} kg · {left.freeM3} m³
              </p>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-medium">Solicitudes que coinciden con la ruta</p>
                {candidates.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    No hay más solicitudes compatibles.
                  </p>
                )}
                <ul className="grid gap-2">
                  {candidates.map((r) => (
                    <li
                      key={r.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {r.from} → {r.to}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {r.shipper} · {r.kg.toLocaleString("es-VE")} kg · {r.m3} m³ ·{" "}
                          {usd(r.price)}
                        </p>
                      </div>
                      <PrimaryButton
                        className="shrink-0 px-3 py-2"
                        onClick={() => setAssigned((a) => ({ ...a, [r.id]: t.id }))}
                      >
                        Asignar
                      </PrimaryButton>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-2 text-sm font-medium">Asignadas a este camión</p>
                {mine.length === 0 && <p className="text-sm text-muted-foreground">Aún ninguna.</p>}
                <ul className="grid gap-2">
                  {mine.map((r) => (
                    <li
                      key={r.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-primary/40 bg-accent/30 p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {r.from} → {r.to}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {r.shipper} · {usd(r.price)}
                        </p>
                      </div>
                      <GhostButton
                        className="shrink-0 px-3 py-2"
                        onClick={() =>
                          setAssigned((a) => {
                            const n = { ...a };
                            delete n[r.id];
                            return n;
                          })
                        }
                      >
                        <Undo2 className="size-4" />
                        Quitar
                      </GhostButton>
                    </li>
                  ))}
                </ul>
                {mine.length > 0 && (
                  <p className="mt-2 text-sm">
                    Ingreso extra del regreso: <b>{usd(mine.reduce((a, r) => a + r.price, 0))}</b>
                  </p>
                )}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
