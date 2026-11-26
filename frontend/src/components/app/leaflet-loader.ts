/**
 * Leaflet toca `window` en cuanto se importa: se carga de forma dinámica SÓLO
 * en el cliente, porque las rutas de TanStack Start se renderizan en SSR.
 * No necesita ninguna clave ni restricción de referente: por eso es el proveedor
 * de reserva cuando Google Maps rechaza `http://localhost:5173`.
 */
import "leaflet/dist/leaflet.css";

export type LeafletModule = typeof import("leaflet");

let cached: Promise<LeafletModule> | null = null;

export function loadLeaflet(): Promise<LeafletModule> {
  if (!cached) {
    cached = import("leaflet").then((mod) => {
      const withDefault = mod as LeafletModule & { default?: LeafletModule };
      return withDefault.default ?? (mod as LeafletModule);
    });
  }
  return cached;
}

export const OSM_TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );
}
