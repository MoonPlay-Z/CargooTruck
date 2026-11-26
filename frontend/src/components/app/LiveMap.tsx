import { useEffect, useRef } from "react";
import { LeafletLiveMap } from "./LeafletLiveMap";
import { MapNotice } from "./MapNotice";
import { useMaps } from "./use-maps";
import type {
  LatLngLiteral,
  MapsMap,
  MapsMarker,
  MapsPolyline,
  MapVehicle,
} from "./google-maps.types";

const truckIcon = (color: string, rot: number) => ({
  path: "M -6 -9 L 6 -9 L 6 9 L -6 9 Z M -6 -9 L 0 -14 L 6 -9",
  fillColor: color,
  fillOpacity: 1,
  strokeColor: "#1f2328",
  strokeWeight: 1.5,
  scale: 1.3,
  rotation: rot,
});

/**
 * Mapa en vivo. Usa Google Maps si la clave es aceptada y, en caso contrario,
 * degrada automáticamente a Leaflet + OpenStreetMap (sin clave ni referente).
 */
export function LiveMap({
  me,
  path,
  vehicles,
  follow,
}: {
  me: LatLngLiteral | null;
  path: LatLngLiteral[];
  vehicles: MapVehicle[];
  follow: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapsMap | null>(null);
  const meMarker = useRef<MapsMarker | null>(null);
  const line = useRef<MapsPolyline | null>(null);
  const others = useRef<Map<string, MapsMarker>>(new Map());
  const { provider, googleNotice, retry } = useMaps();
  const googleReady = provider === "google";

  useEffect(() => {
    if (!googleReady) return;
    const g = window.google;
    if (!el.current || map.current || !g) return;
    map.current = new g.maps.Map(el.current, {
      center: { lat: 10.16, lng: -68.0 },
      zoom: 8,
      clickableIcons: false,
      disableDefaultUI: true,
      zoomControl: true,
    });
    new g.maps.TrafficLayer().setMap(map.current);
  }, [googleReady]);

  // Al cambiar de proveedor se descartan las referencias al SDK de Google.
  useEffect(() => {
    if (googleReady) return;
    map.current = null;
    meMarker.current = null;
    line.current = null;
    others.current.clear();
  }, [googleReady]);

  useEffect(() => {
    if (!googleReady) return;
    const g = window.google;
    if (!g) return;
    line.current?.setMap(null);
    if (path.length > 1) {
      line.current = new g.maps.Polyline({
        path,
        strokeColor: "#4f7a00",
        strokeWeight: 6,
        strokeOpacity: 0.9,
        map: map.current,
      });
      if (!follow) {
        const bounds = new g.maps.LatLngBounds();
        path.forEach((p) => bounds.extend(p));
        map.current?.fitBounds(bounds, 40);
      }
    }
  }, [googleReady, path, follow]);

  useEffect(() => {
    if (!googleReady || !me) return;
    const g = window.google;
    if (!g) return;
    if (!meMarker.current) {
      meMarker.current = new g.maps.Marker({
        map: map.current,
        title: "Tú",
        icon: {
          path: g.maps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: "#b5e61d",
          fillOpacity: 1,
          strokeColor: "#1f2328",
          strokeWeight: 3,
        },
      });
    }
    meMarker.current.setPosition(me);
    if (follow) {
      map.current?.panTo(me);
      if (map.current && map.current.getZoom() < 15) map.current.setZoom(16);
    }
  }, [googleReady, me, follow]);

  useEffect(() => {
    if (!googleReady) return;
    const g = window.google;
    if (!g) return;
    const seen = new Set<string>();
    for (const v of vehicles) {
      seen.add(v.id);
      let marker = others.current.get(v.id);
      if (!marker) {
        marker = new g.maps.Marker({ map: map.current });
        others.current.set(v.id, marker);
      }
      marker.setPosition(v);
      marker.setTitle(`${v.plate || "Vehículo"} · ${Math.round(v.speed)} km/h`);
      marker.setIcon(truckIcon(v.speed > 5 ? "#3b82f6" : "#ef4444", v.heading ?? 0));
    }
    for (const [id, marker] of others.current) {
      if (!seen.has(id)) {
        marker.setMap(null);
        others.current.delete(id);
      }
    }
  }, [googleReady, vehicles]);

  return (
    <div className="relative h-full w-full">
      {googleReady && <div ref={el} className="h-full w-full bg-muted" />}
      {provider === "osm" && (
        <LeafletLiveMap me={me} path={path} vehicles={vehicles} follow={follow} />
      )}
      {provider === null && (
        <div className="grid h-full w-full place-items-center bg-muted text-xs text-muted-foreground">
          Cargando mapa…
        </div>
      )}
      {googleNotice && (
        <MapNotice
          message={googleNotice}
          onRetry={retry}
          className="absolute bottom-3 left-3 right-3"
        />
      )}
    </div>
  );
}
