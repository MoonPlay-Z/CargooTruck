import { useEffect, useRef, useState } from "react";
import type { LeafletMouseEvent, Map as LeafletMap, Marker as LeafletMarker } from "leaflet";
import { loadLeaflet, OSM_ATTRIBUTION, OSM_TILE_URL } from "./leaflet-loader";
import type { LatLngLiteral } from "./google-maps.types";

/** Selector de punto sin clave: clic o arrastre del marcador sobre OSM. */
export function LeafletPicker({
  center,
  value,
  onPick,
}: {
  center: LatLngLiteral;
  value: LatLngLiteral | null;
  onPick: (point: LatLngLiteral) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<LeafletMarker | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !el.current || mapRef.current) return;
      const map = L.map(el.current, { zoomControl: true }).setView([center.lat, center.lng], 12);
      L.tileLayer(OSM_TILE_URL, { maxZoom: 19, attribution: OSM_ATTRIBUTION }).addTo(map);
      const marker = L.marker([center.lat, center.lng], { draggable: true }).addTo(map);
      map.on("click", (event: LeafletMouseEvent) =>
        pick.current({ lat: event.latlng.lat, lng: event.latlng.lng }),
      );
      marker.on("dragend", () => {
        const point = marker.getLatLng();
        pick.current({ lat: point.lat, lng: point.lng });
      });
      mapRef.current = map;
      markerRef.current = marker;
      setReady(true);
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ready && !value) mapRef.current?.panTo([center.lat, center.lng]);
  }, [ready, center, value]);

  useEffect(() => {
    if (!ready || !value) return;
    markerRef.current?.setLatLng([value.lat, value.lng]);
    mapRef.current?.panTo([value.lat, value.lng]);
  }, [ready, value]);

  return (
    <div
      ref={el}
      className="relative z-0 isolate h-full w-full overflow-hidden rounded-xl bg-muted"
    />
  );
}
