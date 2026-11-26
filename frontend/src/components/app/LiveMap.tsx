import { useEffect, useRef, useState } from "react";
import { loadMaps } from "./maps-loader";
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
  const [ready, setReady] = useState(false);

  useEffect(() => {
    loadMaps().then(() => {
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
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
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
  }, [ready, path, follow]);

  useEffect(() => {
    if (!ready || !me) return;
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
  }, [ready, me, follow]);

  useEffect(() => {
    if (!ready) return;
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
  }, [ready, vehicles]);

  return <div ref={el} className="h-full w-full bg-muted" />;
}
