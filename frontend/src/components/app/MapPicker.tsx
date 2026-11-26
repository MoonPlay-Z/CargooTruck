import { useEffect, useRef } from "react";
import { loadMaps } from "./LiveMap";

type LL = { lat: number; lng: number };
export function MapPicker({ center, value, onPick }: { center: LL; value: LL | null; onPick: (p: LL) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const marker = useRef<any>(null);
  const pick = useRef(onPick); pick.current = onPick;
  useEffect(() => {
    loadMaps().then(() => {
      if (!el.current || map.current) return;
      const g = window.google;
      map.current = new g.maps.Map(el.current, { center, zoom: 12, clickableIcons: false, disableDefaultUI: true, zoomControl: true });
      marker.current = new g.maps.Marker({ map: map.current, draggable: true });
      map.current.addListener("click", (e: any) => pick.current({ lat: e.latLng.lat(), lng: e.latLng.lng() }));
      marker.current.addListener("dragend", (e: any) => pick.current({ lat: e.latLng.lat(), lng: e.latLng.lng() }));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (map.current && !value) map.current.panTo(center); }, [center, value]);
  useEffect(() => { if (marker.current) { marker.current.setPosition(value); if (value) map.current.panTo(value); } }, [value]);
  return <div ref={el} className="h-56 w-full rounded-xl bg-muted" />;
}
