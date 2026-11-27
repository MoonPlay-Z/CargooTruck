import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, MapPin, Package, Route as RouteIcon, Share2, Truck } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import {
  Card,
  Field,
  GhostButton,
  PrimaryButton,
  SelectInput,
  TextInput,
} from "@/components/app/Field";
import { MapPicker } from "@/components/app/MapPicker";
import { createShipment } from "@/lib/market.functions";
import { CITY_POS, distanceKm } from "@/lib/geo";
import { validateDateWindow } from "@/lib/date-validation";
import { CITIES } from "@/lib/routes";
import { usd } from "@/lib/mock";
import { PRIORITY_LABEL, calculateTariffQuote, type PriorityLevel } from "@/lib/tariff";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/cargas/nueva")({
  head: () => ({ meta: [{ title: "Publicar carga — CargooTruck" }] }),
  component: Nueva,
});

const BODY_TYPES = ["CAVA", "PLATAFORMA", "GRANELERO", "CHUTO", "350", "NPR", "GANDOLA"] as const;
const BODY_TYPE_WHEELS: Readonly<Record<(typeof BODY_TYPES)[number], number>> = {
  "350": 4,
  NPR: 6,
  CAVA: 6,
  PLATAFORMA: 10,
  GRANELERO: 12,
  CHUTO: 10,
  GANDOLA: 18,
};
const PRODUCT_CATEGORIES = [
  "Alimentos secos",
  "Alimentos refrigerados",
  "Bebidas y consumo masivo",
  "Material de construcción",
  "Repuestos y autopartes",
  "Textiles y calzado",
  "Maquinaria e insumos industriales",
  "Productos químicos / farmacéuticos",
  "Otro",
] as const;
const PACKAGING_UNITS = ["Paletas", "Bultos", "Cajas", "Sacos", "Tambores", "Unidades"] as const;

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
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
  const [origin, setOrigin] = useState<Point | null>(CITY_POS["Valencia"] ?? null);
  const [destination, setDestination] = useState<Point | null>(CITY_POS["Barquisimeto"] ?? null);
  const [receiverContact, setReceiverContact] = useState("");
  const [bodyType, setBodyType] = useState<(typeof BODY_TYPES)[number]>(BODY_TYPES[0]);
  const [weightKg, setWeightKg] = useState("");
  const [volumeM3, setVolumeM3] = useState("");
  const [price, setPrice] = useState("");
  const [tripModality, setTripModality] = useState<"ONE_WAY" | "ROUND_TRIP">("ONE_WAY");
  const [priority, setPriority] = useState<PriorityLevel>("NORMAL");
  const [originAddress, setOriginAddress] = useState("");
  const [destinationAddress, setDestinationAddress] = useState("");
  const [productCategory, setProductCategory] =
    useState<(typeof PRODUCT_CATEGORIES)[number]>("Alimentos secos");
  const [customProduct, setCustomProduct] = useState("");
  const [packagingUnit, setPackagingUnit] = useState<(typeof PACKAGING_UNITS)[number]>("Paletas");
  const [cargoQuantity, setCargoQuantity] = useState("");
  const [allowSharedSpace, setAllowSharedSpace] = useState(false);
  const [pickupStart, setPickupStart] = useState("");
  const [pickupEnd, setPickupEnd] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Vehículo y flota (la cantidad de ruedas proviene del tipo de vehículo)
  const wheels = BODY_TYPE_WHEELS[bodyType];
  const [trailers, setTrailers] = useState(0);
  const [trucksNeeded, setTrucksNeeded] = useState(1);
  const [trucksOwned, setTrucksOwned] = useState(0);

  const resolvedProductType =
    productCategory === "Otro" ? customProduct.trim() : `${productCategory} (${packagingUnit})`;
  const routeKm =
    origin && destination ? Math.max(1, Math.round(distanceKm(origin, destination))) : null;

  const vehicleInfo = {
    wheels,
    capacityKg: Number(weightKg) || 0,
    trailers,
  };

  const tariff = routeKm
    ? calculateTariffQuote({
        distanceKm: routeKm,
        productCategory,
        priority,
        modality: tripModality,
        vehicleInfo,
      })
    : null;

  const pricePerKm = routeKm && Number(price) > 0 ? (Number(price) / routeKm).toFixed(2) : null;

  const trucksRequired = trucksNeeded - trucksOwned;
  const totalSuggested = tariff ? (tariff.suggestedUsd * Math.max(0, trucksRequired)).toFixed(2) : null;

  const applyQuickWindow = (startOffsetHours: number, durationHours: number) => {
    const start = new Date(Date.now() + startOffsetHours * 3_600_000);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + durationHours * 3_600_000);
    setPickupStart(toLocalInput(start));
    setPickupEnd(toLocalInput(end));
  };

  return (
    <>
      <PageHeader eyebrow="Nueva carga" title="Publicar carga" />
      <p className="-mt-2 mb-6 max-w-2xl text-sm text-muted-foreground">
        Indica origen, destino, tipo de mercancía y ventana de recogida para recibir ofertas de
        transportistas en ruta.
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
          const dateCheck = validateDateWindow(pickupStart, pickupEnd, {
            startLabel: "fecha de inicio de recogida",
            endLabel: "fecha límite de recogida",
            minDurationMinutes: 30,
          });
          if (!dateCheck.ok) {
            setError(dateCheck.message);
            toast.error(dateCheck.message);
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
                tripModality,
                ...(originAddress.trim() ? { originAddress: originAddress.trim() } : {}),
                ...(destinationAddress.trim() || receiverContact.trim()
                  ? {
                      destinationAddress: [destinationAddress.trim(), receiverContact.trim()]
                        .filter(Boolean)
                        .join(" · Contacto: "),
                    }
                  : {}),
                ...(resolvedProductType ? { productType: resolvedProductType } : {}),
                ...(cargoQuantity ? { cargoQuantity: Number(cargoQuantity) } : {}),
                allowSharedSpace,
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
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold">
              <Package className="size-4" />
              1. Direcciones y naturaleza de la carga
            </h2>
            {routeKm !== null && (
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                Distancia estimada: ~{routeKm.toLocaleString("es-VE")} km
              </span>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Dirección exacta de origen" hint="Zona, avenida o planta de salida">
              <TextInput
                value={originAddress}
                onChange={(e) => setOriginAddress(e.target.value)}
                placeholder="Zona Industrial Norte, Valencia"
              />
            </Field>
            <Field label="Dirección exacta de destino" hint="Punto exacto de recepción">
              <TextInput
                value={destinationAddress}
                onChange={(e) => setDestinationAddress(e.target.value)}
                placeholder="Av. Libertador, Caracas"
              />
            </Field>
            <Field
              label="Contacto en recepción (opcional)"
              hint="Nombre o teléfono para coordinar la entrega y el PIN"
              className="sm:col-span-2"
            >
              <TextInput
                value={receiverContact}
                onChange={(e) => setReceiverContact(e.target.value)}
                placeholder="María González · 0414-0000000"
              />
            </Field>
            <Field label="Categoría de producto">
              <SelectInput
                value={productCategory}
                onChange={(e) =>
                  setProductCategory(e.target.value as (typeof PRODUCT_CATEGORIES)[number])
                }
                options={PRODUCT_CATEGORIES}
              />
            </Field>
            {productCategory === "Otro" ? (
              <Field label="Especificar producto">
                <TextInput
                  value={customProduct}
                  onChange={(e) => setCustomProduct(e.target.value)}
                  placeholder="Describe el tipo de mercancía"
                  required
                />
              </Field>
            ) : (
              <Field label="Tipo de empaque">
                <SelectInput
                  value={packagingUnit}
                  onChange={(e) =>
                    setPackagingUnit(e.target.value as (typeof PACKAGING_UNITS)[number])
                  }
                  options={PACKAGING_UNITS}
                />
              </Field>
            )}
            <Field label="Cantidad de remolques" hint="Ej. 0, 1, 2">
              <TextInput
                type="number"
                min="0"
                value={trailers}
                onChange={(e) => setTrailers(Number(e.target.value))}
                placeholder="0"
              />
            </Field>
            <Field label="Camiones requeridos para la carga" hint="Ej. 1, 2">
              <TextInput
                type="number"
                min="1"
                value={trucksNeeded}
                onChange={(e) => setTrucksNeeded(Number(e.target.value))}
                placeholder="1"
              />
            </Field>
            <Field label="Camiones que ya posees" hint="Se restarán del total necesario">
              <TextInput
                type="number"
                min="0"
                value={trucksOwned}
                onChange={(e) => setTrucksOwned(Number(e.target.value))}
                placeholder="0"
              />
            </Field>
            <Field label={`Cantidad (${packagingUnit.toLowerCase()})`}>
              <TextInput
                type="number"
                min="1"
                step="1"
                value={cargoQuantity}
                onChange={(e) => setCargoQuantity(e.target.value)}
                placeholder="20"
              />
            </Field>
            <Field label="Peso total (kg)">
              <TextInput
                type="number"
                min="0.01"
                step="0.01"
                required
                value={weightKg}
                onChange={(event) => setWeightKg(event.target.value)}
                placeholder="12000"
              />
            </Field>
            <Field label="Volumen (m³), opcional">
              <TextInput
                type="number"
                min="0"
                step="0.01"
                value={volumeM3}
                onChange={(event) => setVolumeM3(event.target.value)}
                placeholder="42"
              />
            </Field>
            <Field label="Carrocería requerida">
              <SelectInput
                value={bodyType}
                onChange={(event) => setBodyType(event.target.value as (typeof BODY_TYPES)[number])}
                options={BODY_TYPES}
              />
            </Field>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Truck className="size-4" />
            2. Modalidad, tarifa y espacio compartido
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setTripModality("ONE_WAY")}
              className={cn(
                "rounded-xl border p-4 text-left transition",
                tripModality === "ONE_WAY"
                  ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                  : "hover:bg-muted/50",
              )}
            >
              <div className="flex items-center gap-2 font-semibold">
                <RouteIcon className="size-4" />
                Solo Ida
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Traslado hasta el destino. Al entregar con POD el chofer pasa a Modo Retorno
                Disponible automáticamente.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setTripModality("ROUND_TRIP")}
              className={cn(
                "rounded-xl border p-4 text-left transition",
                tripModality === "ROUND_TRIP"
                  ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                  : "hover:bg-muted/50",
              )}
            >
              <div className="flex items-center gap-2 font-semibold">
                <RouteIcon className="size-4" />
                Viaje Redondo (Ida y Vuelta)
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Incluye el retorno contratado con mercancía propia o recolecciones en ruta hasta
                cerrar el ciclo.
              </p>
            </button>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Prioridad del envío">
              <select
                className="w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/20 appearance-none"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
              >
                {(Object.keys(PRIORITY_LABEL) as PriorityLevel[]).map((key) => (
                  <option key={key} value={key}>
                    {PRIORITY_LABEL[key]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Precio ofrecido (USD)">
              <TextInput
                type="number"
                min="0.01"
                step="0.01"
                required
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder={tariff ? String(tariff.suggestedUsd) : "1500"}
              />
              {Number(price) > 0 && (
                <p className="text-xs text-muted-foreground">
                  Monto ofrecido: {usd(Number(price))}
                  {pricePerKm ? ` (~$${pricePerKm}/km)` : ""}. Comisión y pago neto se calculan en
                  el backend.
                </p>
              )}
            </Field>
            {tariff && (
              <div className="sm:col-span-2 rounded-xl border bg-muted/40 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground">
                      Tabulador sugerido: {usd(tariff.suggestedUsd)}
                    </p>
                    <p className="mt-0.5 text-muted-foreground">
                      {tariff.distanceKm} km × ${tariff.ratePerKm.toFixed(2)}/km ({productCategory})
                      × {tariff.priorityFactor.toFixed(2)} (prioridad) ×{" "}
                      {tariff.modalityFactor.toFixed(2)} (
                      {tripModality === "ROUND_TRIP" ? "Viaje Redondo" : "Solo Ida"})
                    </p>
                  </div>
                  <GhostButton
                    type="button"
                    className="px-3 py-1.5 text-xs"
                    onClick={() => setPrice(String(tariff.suggestedUsd))}
                  >
                    Aplicar tarifa tabulada
                  </GhostButton>
                </div>
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="flex w-full cursor-pointer items-start gap-3 rounded-xl border bg-muted/30 p-3.5 text-sm transition hover:bg-muted/50">
                <input
                  type="checkbox"
                  checked={allowSharedSpace}
                  onChange={(e) => setAllowSharedSpace(e.target.checked)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="flex items-center gap-1.5 font-medium">
                    <Share2 className="size-3.5" />
                    Compartir compartimiento restante
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Permite que otras empresas en la misma ruta o estado soliciten usar el espacio
                    libre. La tarifa de carga compartida se calcula proporcionalmente al % de peso
                    ocupado + 10% por consolidación en ruta.
                  </span>
                </span>
              </label>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold">
              <CalendarClock className="size-4" />
              3. Ventana de recogida
            </h2>
            <div className="flex flex-wrap gap-1.5">
              <GhostButton
                type="button"
                className="px-2.5 py-1 text-xs"
                onClick={() => applyQuickWindow(2, 6)}
              >
                Hoy (+2 h)
              </GhostButton>
              <GhostButton
                type="button"
                className="px-2.5 py-1 text-xs"
                onClick={() => applyQuickWindow(18, 8)}
              >
                Mañana
              </GhostButton>
              <GhostButton
                type="button"
                className="px-2.5 py-1 text-xs"
                onClick={() => applyQuickWindow(48, 12)}
              >
                En 48 h
              </GhostButton>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Desde">
              <TextInput
                type="datetime-local"
                required
                min={toLocalInput(new Date())}
                value={pickupStart}
                onChange={(event) => setPickupStart(event.target.value)}
              />
            </Field>
            <Field label="Hasta">
              <TextInput
                type="datetime-local"
                required
                min={pickupStart || toLocalInput(new Date())}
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
