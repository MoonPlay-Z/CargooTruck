// Catálogos del mercado global (cliente y servidor).
export const STATE_BY_CITY: Record<string, string> = {
  Caracas: "Distrito Capital",
  Maracay: "Aragua",
  Valencia: "Carabobo",
  "Puerto Cabello": "Carabobo",
  "San Carlos": "Cojedes",
  Barquisimeto: "Lara",
  Acarigua: "Portuguesa",
  Barinas: "Barinas",
  Mérida: "Mérida",
  Maracaibo: "Zulia",
  "Puerto La Cruz": "Anzoátegui",
  Barcelona: "Anzoátegui",
  Maturín: "Monagas",
};
export const STATES = Array.from(new Set(Object.values(STATE_BY_CITY))).sort();
export const TRIP_MODES = {
  ONE_WAY: { label: "Solo ida", hint: "El camión va y vuelve libre; ideal para retornos vacíos" },
  ROUND_TRIP: { label: "Ida y vuelta", hint: "El mismo camión regresa con carga tuya" },
  CONSOLIDATED: { label: "Consolidado", hint: "Tu carga viaja junto a la de otras empresas" },
  DEDICATED: { label: "Camión exclusivo", hint: "Solo tu carga en el camión" },
} as const;
export type TripMode = keyof typeof TRIP_MODES;
export const isTripMode = (s: string): s is TripMode => s in TRIP_MODES;

/** Una carga coincide con un retorno si su origen y destino están en la ruta de regreso, en orden. */
export function fitsReturn(path: string[], origin: string, dest: string) {
  const a = path.indexOf(origin),
    b = path.indexOf(dest);
  return a >= 0 && b > a;
}
