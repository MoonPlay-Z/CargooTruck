// Espacio libre aproximado del vagón: el chofer elige un nivel simple.
export const SPACE_LEVELS = [
  { free: 0, label: "Lleno", hint: "No cabe nada más" },
  { free: 25, label: "Poquito", hint: "Cabe algo pequeño" },
  { free: 50, label: "La mitad", hint: "Medio vagón libre" },
  { free: 75, label: "Bastante", hint: "Casi todo libre" },
  { free: 100, label: "Vacío", hint: "Vagón libre completo" },
] as const;

export function freeCapacity(freePct: number, maxVolume: number, maxWeight: number) {
  const f = Math.min(100, Math.max(0, freePct)) / 100;
  return { volume: Math.round(maxVolume * f), weight: Math.round((maxWeight * f) / 100) * 100 };
}

// Paleta estándar aprox.: 1,2 m × 1,0 m de base × 1,5 m de alto = 1,8 m³.
export const PALLET_M3 = 1.8;
export const pctFromVolume = (m3: number, maxVolume: number) =>
  maxVolume > 0 ? Math.min(100, Math.max(0, Math.round((m3 / maxVolume) * 100))) : 0;
export const pctFromPallets = (n: number, maxVolume: number) =>
  pctFromVolume(n * PALLET_M3, maxVolume);
export const maxPallets = (maxVolume: number) => Math.floor(maxVolume / PALLET_M3);
export const pctFromSlots = (emptySlots: number, totalSlots: number) =>
  totalSlots > 0 ? Math.round((emptySlots / totalSlots) * 100) : 0;
