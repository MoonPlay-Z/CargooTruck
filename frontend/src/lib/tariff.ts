// Vehicle specific wear factors (USD per km)
// Base wear per km for a standard 4‑wheel truck
const BASE_WEAR_PER_KM = 0.05;
// Additional wear per extra wheel beyond 4
const EXTRA_WHEEL_WEAR = 0.01; // USD per km per extra wheel
// Wear per ton of cargo capacity (kg -> tons)
const CAPACITY_WEAR_PER_TON = 0.02; // USD per km per ton
// Wear per attached trailer
const TRAILER_WEAR = 0.015; // USD per km per trailer

/** Información del vehículo que influye en el cálculo del flete */
export interface VehicleInfo {
  /** Número de ruedas del vehículo (ej. 4, 6, 8) */
  wheels: number;
  /** Capacidad de carga máxima en kilogramos */
  capacityKg: number;
  /** Cantidad de remolques acoplados */
  trailers: number;
}

/**
 * Calcula el costo adicional de desgaste biático por kilómetro
 * combinando factores de ruedas, capacidad y número de remolques.
 */
function vehicleWearPerKm(info: VehicleInfo): number {
  const extraWheels = Math.max(0, info.wheels - 4);
  const capacityTons = info.capacityKg / 1000;
  return (
    BASE_WEAR_PER_KM +
    extraWheels * EXTRA_WHEEL_WEAR +
    capacityTons * CAPACITY_WEAR_PER_TON +
    info.trailers * TRAILER_WEAR
  );
}

export type PriorityLevel = "NORMAL" | "ALTA" | "URGENTE";
export type TripModality = "ONE_WAY" | "ROUND_TRIP";

export const PRODUCT_RATE_PER_KM: Readonly<Record<string, number>> = {
  "Alimentos refrigerados": 2.4,
  "Productos químicos / farmacéuticos": 2.6,
  "Maquinaria e insumos industriales": 2.3,
  "Material de construcción": 2.0,
  "Repuestos y autopartes": 1.9,
  "Alimentos secos": 1.8,
  "Bebidas y consumo masivo": 1.85,
  "Textiles y calzado": 1.7,
  Otro: 1.85,
};

export const PRIORITY_MULTIPLIER: Readonly<Record<PriorityLevel, number>> = {
  NORMAL: 1.0,
  ALTA: 1.2,
  URGENTE: 1.45,
};

export const PRIORITY_LABEL: Readonly<Record<PriorityLevel, string>> = {
  NORMAL: "Normal (Estándar)",
  ALTA: "Alta (+20%)",
  URGENTE: "Urgente (+45%)",
};

export const MODALITY_MULTIPLIER: Readonly<Record<TripModality, number>> = {
  ONE_WAY: 1.0,
  ROUND_TRIP: 1.75,
};

const MIN_FULL_TRIP_USD = 120;
const MIN_SHARED_CARGO_USD = 60;
const SHARED_CONSOLIDATION_FACTOR = 1.1; // +10% por manipulación / parada intermedia

export interface TariffQuote {
  readonly distanceKm: number;
  readonly ratePerKm: number;
  readonly baseUsd: number;
  readonly priorityFactor: number;
  readonly modalityFactor: number;
  readonly suggestedUsd: number;
}

/**
 * Calcula la tarifa base de un envío teniendo en cuenta el desgaste del vehículo.
 * `vehicleInfo` es opcional; si no se provee se usan valores estándares
 * (4 ruedas, 1000 kg de capacidad, sin remolques).
 */
export function calculateTariffQuote(input: {
  distanceKm: number;
  productCategory: string;
  priority: PriorityLevel;
  modality: TripModality;
  vehicleInfo?: VehicleInfo;
}): TariffQuote {
  const distance = Math.max(1, Math.round(input.distanceKm));
  const ratePerKm = PRODUCT_RATE_PER_KM[input.productCategory] ?? PRODUCT_RATE_PER_KM["Otro"]!;
  const vehicle = input.vehicleInfo ?? { wheels: 4, capacityKg: 1000, trailers: 0 };
  const wearPerKm = vehicleWearPerKm(vehicle);
  // Base incluye coste por km + desgaste del vehículo por km
  const baseUsd = Math.max(
    MIN_FULL_TRIP_USD,
    distance * ratePerKm + distance * wearPerKm,
  );
  const priorityFactor = PRIORITY_MULTIPLIER[input.priority];
  const modalityFactor = MODALITY_MULTIPLIER[input.modality];
  const suggestedUsd = Number((baseUsd * priorityFactor * modalityFactor).toFixed(2));
  return {
    distanceKm: distance,
    ratePerKm,
    baseUsd: Number(baseUsd.toFixed(2)),
    priorityFactor,
    modalityFactor,
    suggestedUsd,
  };
}

export interface SharedCargoQuote {
  readonly occupancyPct: number;
  readonly suggestedUsd: number;
}

/**
 * Tarifa proporcional para carga compartida (compartimiento restante):
 * toma la fracción de peso ocupado respecto a la capacidad de referencia
 * (mínimo 15% del flete) + 10% por parada/consolidación en ruta.
 * Incluye el desgaste del vehículo según `vehicleInfo`.
 */
export function calculateSharedCargoQuote(input: {
  distanceKm: number;
  requestedWeightKg: number;
  referenceCapacityKg: number;
  ratePerKm?: number;
  vehicleInfo?: VehicleInfo;
}): SharedCargoQuote {
  const distance = Math.max(1, Math.round(input.distanceKm));
  const rate = input.ratePerKm ?? 1.85;
  const vehicle = input.vehicleInfo ?? { wheels: 4, capacityKg: 1000, trailers: 0 };
  const wearPerKm = vehicleWearPerKm(vehicle);
  // Base del tramo completo incluye desgaste del vehículo
  const fullRouteBase = Math.max(
    MIN_FULL_TRIP_USD,
    distance * rate + distance * wearPerKm,
  );
  const cap = Math.max(1000, input.referenceCapacityKg || 10000);
  const ratio = Math.min(1, Math.max(0.15, input.requestedWeightKg / cap));
  const raw = fullRouteBase * ratio * SHARED_CONSOLIDATION_FACTOR;
  const suggestedUsd = Number(Math.max(MIN_SHARED_CARGO_USD, raw).toFixed(2));
  return {
    occupancyPct: Math.round(ratio * 100),
    suggestedUsd,
  };
}
