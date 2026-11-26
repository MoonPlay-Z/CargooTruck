/**
 * Carga el SDK de Google Maps una sola vez.
 * Se mantiene FUERA de `LiveMap.tsx` para no mezclar exports de componentes
 * con utilidades (regla `react-refresh/only-export-components`).
 *
 * `RefererNotAllowedMapError` NO se arregla desde el frontend: la clave de
 * navegador debe autorizar el referente HTTP del sitio en Google Cloud Console.
 * Aquí se detecta (`gm_authFailure`), se explica con la URL exacta y se evita
 * el fallo silencioso: antes, si el script fallaba, la promesa quedaba pendiente
 * para siempre y el mapa se veía como un recuadro gris vacío.
 */

export type MapsAuthFailureListener = (message: string) => void;

const SCRIPT_ATTR = "data-srv-google-maps";
const LOAD_TIMEOUT_MS = 15_000;

const listeners = new Set<MapsAuthFailureListener>();
let loading: Promise<void> | null = null;
let authFailure: string | null = null;

/**
 * Clave propia primero: la del conector de Lovable suele estar restringida a
 * los dominios de su preview y por eso falla en `http://localhost:5173`.
 */
function browserKey(): { key: string; own: boolean } {
  const env = import.meta.env;
  const own = (env["VITE_GOOGLE_MAPS_BROWSER_KEY"] ?? "").trim();
  const connector = (env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"] ?? "").trim();
  return own ? { key: own, own: true } : { key: connector, own: false };
}

function isLoopbackHost(): boolean {
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
}

function authFailureMessage(): string {
  const origin = window.location.origin;
  return `Google Maps rechazó la clave de navegador para ${origin} (RefererNotAllowedMapError o clave no autorizada). Autoriza ${origin}/* en las restricciones de referente HTTP de la clave en Google Cloud Console, o define VITE_GOOGLE_MAPS_BROWSER_KEY con una clave propia. Los cambios pueden tardar unos minutos en propagarse.`;
}

/** Se avisa también si el rechazo llega DESPUÉS de que el SDK haya cargado. */
export function onMapsAuthFailure(listener: MapsAuthFailureListener): () => void {
  listeners.add(listener);
  if (authFailure !== null) listener(authFailure);
  return () => {
    listeners.delete(listener);
  };
}

/** Permite reintentar tras un error de red o tras corregir la configuración. */
export function resetMaps(): void {
  loading = null;
  authFailure = null;
  document.querySelectorAll(`script[${SCRIPT_ATTR}]`).forEach((node) => node.remove());
  delete window.google;
}

export function loadMaps(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Maps sólo se carga en el navegador."));
  }
  if (authFailure !== null) return Promise.reject(new Error(authFailure));
  if (window.google?.maps?.Map) return Promise.resolve();
  if (loading) return loading;

  const { key, own } = browserKey();
  if (!key) {
    return Promise.reject(
      new Error(
        "Falta la clave de Google Maps: define VITE_GOOGLE_MAPS_BROWSER_KEY (o VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY) en frontend/.env. Mientras tanto se usa OpenStreetMap.",
      ),
    );
  }
  // La clave del conector de Lovable está restringida a sus dominios de preview:
  // en localhost SIEMPRE da RefererNotAllowedMapError y no la podemos editar.
  // Se evita el intento (y el error en consola) y se pasa directo a OSM.
  if (!own && isLoopbackHost()) {
    return Promise.reject(
      new Error(
        "La clave del conector de Lovable sólo está autorizada para sus dominios de preview. En localhost se usa OpenStreetMap; para Google Maps define VITE_GOOGLE_MAPS_BROWSER_KEY con una clave propia y autoriza http://localhost:5173/*.",
      ),
    );
  }

  const channel = (import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID"] ?? "").trim();
  const query = new URLSearchParams({
    key,
    loading: "async",
    callback: "__initSrvMap",
    language: "es",
    region: "VE",
    ...(channel ? { channel } : {}),
  });

  loading = new Promise<void>((resolve, reject) => {
    let settled = false;
    let timer = 0;
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${query.toString()}`;
    script.async = true;
    script.setAttribute(SCRIPT_ATTR, "");

    const cleanup = () => window.clearTimeout(timer);
    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      loading = null;
      script.remove();
      reject(error);
    };
    const failAuth = () => {
      authFailure = authFailureMessage();
      for (const listener of listeners) listener(authFailure);
      fail(new Error(authFailure));
    };

    window.__initSrvMap = succeed;
    window.gm_authFailure = failAuth;
    script.onerror = () =>
      fail(
        new Error("No se pudo descargar el SDK de Google Maps (red o bloqueador de contenido)."),
      );
    timer = window.setTimeout(
      () =>
        fail(
          new Error(
            "Google Maps tardó demasiado en cargar (revisa la red o el bloqueador de scripts).",
          ),
        ),
      LOAD_TIMEOUT_MS,
    );
    document.head.appendChild(script);
  });
  return loading;
}
