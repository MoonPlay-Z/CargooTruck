import { useEffect, useRef, useState } from "react";

type LL = { lat: number; lng: number };
export type MapVehicle = LL & { id: string; plate: string; speed: number; heading: number | null; updatedAt?: string };

declare global { interface Window { __initSrvMap?: () => void; google?: any } }

let loading: Promise<void> | null = null;
export function loadMaps(): Promise<void> {
  if (window.google?.maps?.Map) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve) => {
    window.__initSrvMap = () => resolve();
    const env = import.meta.env;
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"]}&loading=async&callback=__initSrvMap&language=es&region=VE&channel=${env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID"]}`;
    s.async = true;
    document.head.appendChild(s);
  });
  return loading;
}

const truckIcon = (color: string, rot: number) => ({
  path: "M -6 -9 L 6 -9 L 6 9 L -6 9 Z M -6 -9 L 0 -14 L 6 -9", fillColor: color, fillOpacity: 1,
  strokeColor: "#1f2328", strokeWeight: 1.5, scale: 1.3, rotation: rot,
});

export function LiveMap({ me, path, vehicles, follow }: { me: LL | null; path: LL[]; vehicles: MapVehicle[]; follow: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const meMarker = useRef<any>(null);
  const line = useRef<any>(null);
  const others = useRef<Map<string, any>>(new Map());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    loadMaps().then(() => {
      if (!el.current || map.current) return;
      const g = window.google;
      map.current = new g.maps.Map(el.current, { center: { lat: 10.16, lng: -68.0 }, zoom: 8, clickableIcons: false, disableDefaultUI: true, zoomControl: true });
      new g.maps.TrafficLayer().setMap(map.current);
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const g = window.google;
    line.current?.setMap(null);
    if (path.length > 1) {
      line.current = new g.maps.Polyline({ path, strokeColor: "#4f7a00", strokeWeight: 6, strokeOpacity: 0.9, map: map.current });
      if (!follow) { const b = new g.maps.LatLngBounds(); path.forEach((p) => b.extend(p)); map.current.fitBounds(b, 40); }
    }
  }, [ready, path, follow]);

  useEffect(() => {
    if (!ready || !me) return;
    const g = window.google;
    if (!meMarker.current) meMarker.current = new g.maps.Marker({ map: map.current, title: "Tú", icon: { path: g.maps.SymbolPath.CIRCLE, scale: 9, fillColor: "#b5e61d", fillOpacity: 1, strokeColor: "#1f2328", strokeWeight: 3 } });
    meMarker.current.setPosition(me);
    if (follow) { map.current.panTo(me); if (map.current.getZoom() < 15) map.current.setZoom(16); }
  }, [ready, me, follow]);

  useEffect(() => {
    if (!ready) return;
    const g = window.google;
    const seen = new Set<string>();
    for (const v of vehicles) {
      seen.add(v.id);
      let m = others.current.get(v.id);
      if (!m) { m = new g.maps.Marker({ map: map.current }); others.current.set(v.id, m); }
      m.setPosition(v); m.setTitle(`${v.plate || "Vehículo"} · ${Math.round(v.speed)} km/h`);
      m.setIcon(truckIcon(v.speed > 5 ? "#3b82f6" : "#ef4444", v.heading ?? 0));
    }
    for (const [id, m] of others.current) if (!seen.has(id)) { m.setMap(null); others.current.delete(id); }
  }, [ready, vehicles]);

  return <div ref={el} className="h-full w-full bg-muted" />;
}
