/**
 * Enlaces que se abren desde OTRO dispositivo (QR).
 * `window.location.origin` suele ser `localhost`, que un teléfono no puede
 * resolver: `VITE_PUBLIC_APP_URL` permite fijar la IP de la red o el dominio
 * público sin tocar el código.
 */

export function publicAppUrl(): string {
  const configured = import.meta.env["VITE_PUBLIC_APP_URL"]?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (typeof window === "undefined") return "";
  return window.location.origin.replace(/\/+$/, "");
}

/** Pantalla del chofer: el viaje concreto si hay tripId, si no el modo ruta. */
export function driverPath(tripId?: string): string {
  return tripId ? `/app/viajes/${encodeURIComponent(tripId)}` : "/app/gps";
}

export function driverUrl(base: string, tripId?: string): string {
  return `${base}${driverPath(tripId)}`;
}

/** Enlace directo al login móvil del chofer con retorno al modo ruta GPS. */
export function driverLoginUrl(base: string): string {
  return `${base}/login?next=${encodeURIComponent("/app/gps")}`;
}

/** `localhost`/`127.0.0.1` sólo son alcanzables desde el propio equipo. */
export function isLoopbackUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(url);
}
