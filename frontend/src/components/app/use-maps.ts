import { useState } from "react";
import { resetMaps } from "./maps-loader";

export type MapsProvider = "google" | "osm";

export interface MapsState {
  /** `null` mientras se decide el proveedor. */
  readonly provider: MapsProvider | null;
  /** Motivo por el que Google se degradó a OSM; `null` si Google funciona. */
  readonly googleNotice: string | null;
  readonly retry: () => void;
}

/**
 * Usa OpenStreetMap (Leaflet) como proveedor principal de mapas.
 * Google Maps se reserva para enlaces de navegación hacia los móviles.
 */
export function useMaps(): MapsState {
  const [state] = useState<{
    provider: MapsProvider | null;
    googleNotice: string | null;
  }>({ provider: "osm", googleNotice: null });

  const retry = () => {
    resetMaps();
  };

  return { ...state, retry };
}
