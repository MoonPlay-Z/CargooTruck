import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { Card, Field, GhostButton, PrimaryButton, TextInput } from "@/components/app/Field";
import { MapPicker } from "@/components/app/MapPicker";
import { CITY_POS } from "@/lib/geo";
import { validateDateWindow } from "@/lib/date-validation";
import { KYC_LABEL, LICENSE_LABEL, labelOf } from "@/lib/labels";
import { useLegacyOperations } from "@/lib/live-data";
import { assignFleetUnit, createOneWayTrip } from "@/lib/backend.functions";
import type { LatLngLiteral } from "@/components/app/google-maps.types";

export const Route = createFileRoute("/app/viajes/nuevo")({ component: NuevoViaje });

const selectCls =
  "w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/20 appearance-none";

function defaultLocalDatetime(offsetHours: number): string {
  const date = new Date(Date.now() + offsetHours * 3_600_000);
  date.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function NuevoViaje() {
  const queryClient = useQueryClient();
  const { members, vehicles, trailers, snapshot } = useLegacyOperations();
  const nav = useNavigate();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const openShipments = (snapshot?.shipments ?? []).filter((s) => s.status !== "COMPLETED");
  const drivers = members.filter((m) => m.role === "COMPANY_DRIVER");
  const units = vehicles.filter((v) => v.status !== "MAINTENANCE");

  const [shipmentId, setShipmentId] = useState("");
  const [origin, setOrigin] = useState<LatLngLiteral>(CITY_POS["Valencia"]!);
  const [destination, setDestination] = useState<LatLngLiteral>(CITY_POS["Caracas"]!);
  const [startAt, setStartAt] = useState(() => defaultLocalDatetime(1));
  const [originalEta, setOriginalEta] = useState(() => defaultLocalDatetime(5));

  const [driverId, setDriverId] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [trailerPlate, setTrailerPlate] = useState("");
  const [createdTripId, setCreatedTripId] = useState<string | null>(null);
  const [assignWarning, setAssignWarning] = useState<string | null>(null);

  const createTripFn = useServerFn(createOneWayTrip);
  const assignUnitFn = useServerFn(assignFleetUnit);

  const mutation = useMutation({
    mutationFn: async () => {
      const trip = await createTripFn({
        data: {
          origin,
          destination,
          routeCorridor: [origin, destination],
          startAt: new Date(startAt).toISOString(),
          originalEta: new Date(originalEta).toISOString(),
          ...(shipmentId ? { shipmentRequestId: shipmentId } : {}),
        },
      });
      let warning: string | null = null;
      if (vehiclePlate) {
        try {
          await assignUnitFn({
            data: {
              tripId: trip.tripId,
              vehiclePlate,
              ...(driverId ? { driverId } : {}),
              ...(trailerPlate ? { trailerPlate } : {}),
            },
          });
        } catch (err) {
          warning =
            err instanceof Error
              ? err.message
              : "El viaje se creó pero no se pudo asignar la unidad todavía.";
        }
      }
      return { tripId: trip.tripId, warning };
    },
    onSuccess: ({ tripId, warning }) => {
      setCreatedTripId(tripId);
      setAssignWarning(warning);
      if (warning) {
        toast.warning(`Viaje creado (${tripId}). Asignación pendiente: ${warning}`);
      } else {
        toast.success("Viaje creado en el backend");
      }
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
      setStep(3);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "No se pudo crear el viaje.");
    },
  });

  const handleShipmentChange = (id: string) => {
    setShipmentId(id);
    const found = openShipments.find((s) => s.id === id);
    if (found) {
      setOrigin(found.origin);
      setDestination(found.destination);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Viajes" title="Crear viaje y asignar unidad" />
      <div className="mb-6 flex gap-2">
        {["Viaje", "Asignación", "Listo"].map((s, i) => (
          <div key={s} className="flex-1">
            <div className={`h-1 rounded-full ${step > i ? "bg-primary" : "bg-border"}`} />
            <p className="mt-2 text-xs text-muted-foreground">
              {i + 1}. {s}
            </p>
          </div>
        ))}
      </div>
      <Card className="max-w-3xl">
        {step === 1 && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const check = validateDateWindow(startAt, originalEta, {
                startLabel: "salida programada",
                endLabel: "ETA estimada",
                minDurationMinutes: 30,
              });
              if (!check.ok) {
                toast.error(check.message);
                return;
              }
              setStep(2);
            }}
          >
            <Field
              label="Carga asociada (opcional)"
              hint="Puedes vincular una carga o definir el corredor libremente en OpenStreetMap"
            >
              <select
                className={selectCls}
                value={shipmentId}
                onChange={(e) => handleShipmentChange(e.target.value)}
              >
                <option value="">Viaje libre (sin carga previa)</option>
                {openShipments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id.slice(0, 8)} · {s.requiredBodyType} · {s.weightKg} kg
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Salida programada">
                <TextInput
                  type="datetime-local"
                  min={defaultLocalDatetime(0)}
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  required
                />
              </Field>
              <Field label="ETA estimada">
                <TextInput
                  type="datetime-local"
                  min={startAt || defaultLocalDatetime(0)}
                  value={originalEta}
                  onChange={(e) => setOriginalEta(e.target.value)}
                  required
                />
              </Field>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-medium">Origen (OpenStreetMap)</p>
                <MapPicker center={origin} value={origin} onPick={setOrigin} />
              </div>
              <div>
                <p className="mb-2 text-sm font-medium">Destino (OpenStreetMap)</p>
                <MapPicker center={destination} value={destination} onPick={setDestination} />
              </div>
            </div>
            <PrimaryButton type="submit">Continuar</PrimaryButton>
          </form>
        )}
        {step === 2 && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate();
            }}
          >
            <Field label="Chofer" hint="Opcional al crear; obligatorio para iniciar ruta">
              <select
                className={selectCls}
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
              >
                <option value="">Sin asignar por ahora</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.cedula} · {labelOf(LICENSE_LABEL, d.license)} (
                    {labelOf(KYC_LABEL, d.kyc)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Vehículo">
              <select
                className={selectCls}
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
              >
                <option value="">Sin asignar por ahora</option>
                {units.map((v) => (
                  <option key={v.plate} value={v.plate}>
                    {v.plate} · {v.body} ({labelOf(KYC_LABEL, v.kyc)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Remolque">
              <select
                className={selectCls}
                value={trailerPlate}
                onChange={(e) => setTrailerPlate(e.target.value)}
              >
                <option value="">Sin remolque</option>
                {trailers.map((t) => (
                  <option key={t.plate} value={t.plate}>
                    {t.plate} · {t.body}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex gap-2">
              <GhostButton type="button" disabled={mutation.isPending} onClick={() => setStep(1)}>
                Volver
              </GhostButton>
              <PrimaryButton type="submit" disabled={mutation.isPending} className="flex-1">
                {mutation.isPending
                  ? "Creando viaje…"
                  : vehiclePlate
                    ? "Crear viaje y asignar unidad"
                    : "Crear viaje"}
              </PrimaryButton>
            </div>
          </form>
        )}
        {step === 3 && (
          <div>
            <div className="grid size-10 place-items-center rounded-full bg-accent">
              <Check className="size-5" />
            </div>
            <h2 className="mt-4 font-display text-xl font-semibold">
              {assignWarning ? "Viaje creado (asignación pendiente)" : "Viaje creado"}
            </h2>
            {createdTripId && (
              <p className="mt-1 font-mono text-xs text-muted-foreground">ID: {createdTripId}</p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              {assignWarning ??
                "El viaje quedó registrado en el backend y el retorno se emparejará automáticamente."}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {createdTripId && (
                <GhostButton
                  onClick={() =>
                    nav({ to: "/app/viajes/$tripId", params: { tripId: createdTripId } })
                  }
                >
                  Ver viaje
                </GhostButton>
              )}
              <PrimaryButton onClick={() => nav({ to: "/app/viajes" })}>Ir a viajes</PrimaryButton>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
