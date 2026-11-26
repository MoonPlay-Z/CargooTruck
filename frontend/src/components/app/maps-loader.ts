/**
 * Carga el SDK de Google Maps una sola vez.
 * Se mantiene FUERA de `LiveMap.tsx` para no mezclar exports de componentes
 * con utilidades (regla `react-refresh/only-export-components`).
 */
let loading: Promise<void> | null = null;

export function loadMaps(): Promise<void> {
  if (window.google?.maps?.Map) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve) => {
    window.__initSrvMap = () => resolve();
    const env = import.meta.env;
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"]}&loading=async&callback=__initSrvMap&language=es&region=VE&channel=${env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID"]}`;
    script.async = true;
    document.head.appendChild(script);
  });
  return loading;
}
