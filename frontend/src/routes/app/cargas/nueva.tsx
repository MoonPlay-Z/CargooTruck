import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, MapPin, Package } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { Card, Field, PrimaryButton, SelectInput, TextInput } from "@/components/app/Field";
import { MapPicker } from "@/components/app/MapPicker";
import { createShipment } from "@/lib/market.functions";
import { CITY_POS } from "@/lib/geo";
import { CITIES } from "@/lib/routes";
import { usd } from "@/lib/mock";

export const Route = createFileRoute("/app/cargas/nueva")({
  head: () => ({ meta: [{ title: "Publicar carga — Sin Retorno Vacío" }] }),
  component: Nueva,
});

const BODY_TYPES = ["CAVA", "PLATAFORMA", "GRANELERO", "CHUTO", "350", "NPR", "GANDOLA"] as const;
type Point = { lat: number; lng: number };

function LocationField({
  label,
  city,
  setCity,
  point,
  setPoint,
}: {
  label: string;
  city: string;
  setCity: (value: string) => void;
  point: Point | null;
  setPoint: (value: Point | null) => void;
}) {
  const [mapOpen, setMapOpen] = useState(false);
  return (
    <Card>
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <MapPin className="size-4" />
        {label}
      </h2>
      <Field label="Ciudad de referencia">
        <SelectInput
          value={city}
          onChange={(event) => {
            setCity(event.target.value);
            setPoint(null);
          }}
          options={CITIES}
        />
      </Field>
      <button
        type="button"
        className="mt-3 rounded-xl border px-3 py-2 text-sm"
        onClick={() => setMapOpen((open) => !open)}
      >
        {mapOpen ? "Ocultar mapa" : point ? "Ajustar ubicación" : "Marcar ubicación exacta"}
      </button>
      {mapOpen && (
        <div className="mt-3">
          <MapPicker
            center={CITY_POS[city] ?? { lat: 10.16, lng: -68 }}
            value={point}
            onPick={setPoint}
          />
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {point
          ? `Coordenadas: ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`
          : "Debes marcar las coordenadas exactas para que el backend pueda calcular coincidencias."}
      </p>
    </Card>
  );
}

function Nueva() {
  const navigate = useNavigate();
  const create = useServerFn(createShipment);
  const [originCity, setOriginCity] = useState("Valencia");
  const [destinationCity, setDestinationCity] = useState("Barquisimeto");
  const [origin, setOrigin] = useState<Point | null>(null);
  const [destination, setDestination] = useState<Point | null>(null);
  const [bodyType, setBodyType] = useState<(typeof BODY_TYPES)[number]>(BODY_TYPES[0]);
  const [weightKg, setWeightKg] = useState("");
  const [volumeM3, setVolumeM3] = useState("");
  const [price, setPrice] = useState("");
  const [pickupStart, setPickupStart] = useState("");
  const [pickupEnd, setPickupEnd] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <>
      <PageHeader eyebrow="Nueva carga" title="Publicar carga" />
      <p className="-mt-2 mb-6 max-w-2xl text-sm text-muted-foreground">
        Esta publicación usa los campos que el backend acepta y almacena. El sistema calcula las
        coincidencias con los viajes disponibles.
      </p>
      <form
        className="grid gap-5 lg:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          if (!origin || !destination) {
            setError("Marca en el mapa el punto de origen y el de destino.");
            return;
          }
          if (new Date(pickupEnd).getTime() <= new Date(pickupStart).getTime()) {
            setError("La fecha límite debe ser posterior al inicio de recogida.");
            return;
          }

          setBusy(true);
          try {
            await create({
              data: {
                origin,
                destination,
                requiredBodyType: bodyType,
                weightKg: Number(weightKg).toFixed(2),
                ...(volumeM3 ? { volumeM3: Number(volumeM3).toFixed(2) } : {}),
                pickupWindowStart: new Date(pickupStart).toISOString(),
                pickupWindowEnd: new Date(pickupEnd).toISOString(),
                offeredPriceUsd: Number(price).toFixed(2),
              },
            });
            toast.success("Carga publicada en el backend");
            await navigate({ to: "/app/mercado" });
          } catch (submitError) {
            const message =
              submitError instanceof Error ? submitError.message : "No se pudo publicar.";
            setError(message);
            toast.error(message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <LocationField
          label="Origen"
          city={originCity}
          setCity={setOriginCity}
          point={origin}
          setPoint={setOrigin}
        />
        <LocationField
          label="Destino"
          city={destinationCity}
          setCity={setDestinationCity}
          point={destination}
          setPoint={setDestination}
        />
        <Card className="lg:col-span-2">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Package className="size-4" />
            Detalles de la carga
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Carrocería requerida">
              <SelectInput
                value={bodyType}
                onChange={(event) => setBodyType(event.target.value as (typeof BODY_TYPES)[number])}
                options={BODY_TYPES}
              />
            </Field>
            <Field label="Peso (kg)">
              <TextInput
                type="number"
                min="0.01"
                step="0.01"
                required
                value={weightKg}
                onChange={(event) => setWeightKg(event.target.value)}
              />
            </Field>
            <Field label="Volumen (m³), opcional">
              <TextInput
                type="number"
                min="0"
                step="0.01"
                value={volumeM3}
                onChange={(event) => setVolumeM3(event.target.value)}
              />
            </Field>
            <Field label="Precio ofrecido (USD)">
              <TextInput
                type="number"
                min="0.01"
                step="0.01"
                required
                value={price}
                onChange={(event) => setPrice(event.target.value)}
              />
              {Number(price) > 0 && (
                <p className="text-xs text-muted-foreground">
                  El monto ofrecido es {usd(Number(price))}; comisión y pago neto se calculan en el
                  backend.
                </p>
              )}
            </Field>
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <CalendarClock className="size-4" />
            Ventana de recogida
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Desde">
              <TextInput
                type="datetime-local"
                required
                value={pickupStart}
                onChange={(event) => setPickupStart(event.target.value)}
              />
            </Field>
            <Field label="Hasta">
              <TextInput
                type="datetime-local"
                required
                value={pickupEnd}
                onChange={(event) => setPickupEnd(event.target.value)}
              />
            </Field>
          </div>
        </Card>
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm lg:col-span-2"
          >
            {error}
          </p>
        )}
        <div className="lg:col-span-2">
          <PrimaryButton type="submit" disabled={busy}>
            {busy ? "Publicando…" : "Publicar carga"}
          </PrimaryButton>
        </div>
      </form>
    </>
  );
}
