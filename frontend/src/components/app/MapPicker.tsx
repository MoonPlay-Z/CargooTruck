import { useEffect, useRef } from "react";
import { loadMaps } from "./maps-loader";
import type { LatLngLiteral, MapsMap, MapsMarker } from "./google-maps.types";

export function MapPicker({
  center,
  value,
  onPick,
}: {
  center: LatLngLiteral;
  value: LatLngLiteral | null;
  onPick: (p: LatLngLiteral) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapsMap | null>(null);
  const marker = useRef<MapsMarker | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    loadMaps().then(() => {
      const g = window.google;
      if (!el.current || map.current || !g) return;
      map.current = new g.maps.Map(el.current, {
        center,
        zoom: 12,
        clickableIcons: false,
        disableDefaultUI: true,
        zoomControl: true,
      });
      marker.current = new g.maps.Marker({ map: map.current, draggable: true });
      const readPoint = (e: { latLng: { lat(): number; lng(): number } }) =>
        pick.current({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      map.current.addListener("click", readPoint);
      marker.current.addListener("dragend", readPoint);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (map.current && !value) map.current.panTo(center);
  }, [center, value]);

  useEffect(() => {
    if (marker.current) {
      marker.current.setPosition(value);
      if (value) map.current?.panTo(value);
    }
  }, [value]);

  return <div ref={el} className="h-56 w-full rounded-xl bg-muted" />;
}
