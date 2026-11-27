import { useEffect, useRef, useState } from "react";
import type {
  Map as LeafletMap,
  Marker as LeafletMarker,
  Polyline as LeafletPolyline,
} from "leaflet";
import {
  escapeHtml,
  loadLeaflet,
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  type LeafletModule,
} from "./leaflet-loader";
import type { LatLngLiteral, MapVehicle } from "./google-maps.types";

function truckIcon(L: LeafletModule, color: string, symbol = "T") {
  return L.divIcon({
    className: "",
    html: `<span style="display:grid;place-items:center;width:24px;height:24px;border-radius:6px;background:${color};border:2px solid #1f2328;color:#fff;font-size:11px;font-weight:700">${symbol}</span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

/** Mapa en vivo sin clave: OpenStreetMap vía Leaflet. Misma API que `LiveMap`. */
export function LeafletLiveMap({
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
  const api = useRef<LeafletModule | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const meMarker = useRef<LeafletMarker | null>(null);
  const line = useRef<LeafletPolyline | null>(null);
  const others = useRef<Map<string, LeafletMarker>>(new Map());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const markers = others.current;
    loadLeaflet().then((L) => {
      if (cancelled || !el.current || mapRef.current) return;
      api.current = L;
      const map = L.map(el.current, { zoomControl: true }).setView([10.16, -68.0], 8);
      L.tileLayer(OSM_TILE_URL, { maxZoom: 19, attribution: OSM_ATTRIBUTION }).addTo(map);
      mapRef.current = map;
      setReady(true);
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      meMarker.current = null;
      line.current = null;
      markers.clear();
    };
  }, []);

  useEffect(() => {
    const L = api.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    line.current?.remove();
    line.current = null;
    if (path.length > 1) {
      const points = path.map((p): [number, number] => [p.lat, p.lng]);
      line.current = L.polyline(points, { color: "#4f7a00", weight: 6, opacity: 0.9 }).addTo(map);
      if (!follow) map.fitBounds(line.current.getBounds(), { padding: [40, 40] });
    }
  }, [ready, path, follow]);

  useEffect(() => {
    const L = api.current;
    const map = mapRef.current;
    if (!ready || !L || !map || !me) return;
    if (!meMarker.current) {
      meMarker.current = L.marker([me.lat, me.lng], {
        title: "Tú",
        icon: L.divIcon({
          className: "",
          html: '<span style="display:block;width:18px;height:18px;border-radius:50%;background:#b5e61d;border:3px solid #1f2328"></span>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
      }).addTo(map);
    } else {
      meMarker.current.setLatLng([me.lat, me.lng]);
    }
    if (follow) {
      map.panTo([me.lat, me.lng]);
      if (map.getZoom() < 15) map.setZoom(16);
    }
  }, [ready, me, follow]);

  useEffect(() => {
    const L = api.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    const seen = new Set<string>();
    for (const vehicle of vehicles) {
      seen.add(vehicle.id);
      let marker = others.current.get(vehicle.id);
      if (!marker) {
        marker = L.marker([vehicle.lat, vehicle.lng], { icon: truckIcon(L, "#3b82f6") }).addTo(map);
        others.current.set(vehicle.id, marker);
      } else {
        marker.setLatLng([vehicle.lat, vehicle.lng]);
      }
      if (vehicle.markerKind === "OFFICE") {
        marker.setIcon(truckIcon(L, "#6366f1", "O"));
        marker.bindTooltip(
          escapeHtml(`Oficina física: ${vehicle.officeName || "Transportista"} · ${vehicle.plate}`),
        );
      } else {
        const isAvailable = vehicle.availabilityLabel === "Disponible";
        const color = isAvailable ? "#10b981" : vehicle.speed > 5 ? "#3b82f6" : "#f59e0b";
        marker.setIcon(truckIcon(L, color, "T"));
        const parts = [
          `${vehicle.plate || "Vehículo"}${vehicle.bodyType ? ` (${vehicle.bodyType})` : ""}`,
          vehicle.driverName ? `Chofer: ${vehicle.driverName}` : null,
          vehicle.availabilityLabel ?? null,
          vehicle.tripPhaseLabel ?? null,
        ].filter(Boolean);
        marker.bindTooltip(escapeHtml(parts.join(" · ")));
      }
    }
    for (const [id, marker] of others.current) {
      if (!seen.has(id)) {
        marker.remove();
        others.current.delete(id);
      }
    }
  }, [ready, vehicles]);

  return <div ref={el} className="relative z-0 isolate h-full w-full overflow-hidden bg-muted" />;
}
