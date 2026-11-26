import { useEffect, useState } from "react";
import { loadMaps, onMapsAuthFailure, resetMaps } from "./maps-loader";

export type MapsProvider = "google" | "osm";

export interface MapsState {
  /** `null` mientras se decide el proveedor. */
  readonly provider: MapsProvider | null;
  /** Motivo por el que Google se degradó a OSM; `null` si Google funciona. */
  readonly googleNotice: string | null;
  readonly retry: () => void;
}

/**
 * Intenta Google Maps y, si la clave es rechazada (RefererNotAllowedMapError),
 * pasa automáticamente a Leaflet + OpenStreetMap, que no requiere clave.
 * El mapa NUNCA se queda en un recuadro gris vacío.
 */
export function useMaps(): MapsState {
  const [state, setState] = useState<{
    provider: MapsProvider | null;
    googleNotice: string | null;
  }>({ provider: null, googleNotice: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    // gm_authFailure puede llegar DESPUÉS de que el SDK haya resuelto.
    const unsubscribe = onMapsAuthFailure((message) => {
      if (active) setState({ provider: "osm", googleNotice: message });
    });
    loadMaps().then(
      () => {
        if (active) setState({ provider: "google", googleNotice: null });
      },
      (cause: unknown) => {
        if (!active) return;
        setState({
          provider: "osm",
          googleNotice: cause instanceof Error ? cause.message : "Google Maps no está disponible.",
        });
      },
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt]);

  const retry = () => {
    resetMaps();
    setState({ provider: null, googleNotice: null });
    setAttempt((value) => value + 1);
  };

  return { ...state, retry };
}
