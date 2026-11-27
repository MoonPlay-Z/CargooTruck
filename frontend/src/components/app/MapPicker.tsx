import { useEffect, useRef, useState } from "react";
import { Field, GhostButton, TextInput } from "@/components/app/Field";
import { LeafletPicker } from "./LeafletPicker";
import { GoogleMapsMobileLink, MapNotice } from "./MapNotice";
import { useMaps } from "./use-maps";
import type { LatLngLiteral, MapsMap, MapsMarker } from "./google-maps.types";

/**
 * Alternativa sin mapa: permite publicar una carga aunque ningún proveedor
 * cartográfico esté disponible.
 */
function ManualPoint({
  center,
  onPick,
}: {
  center: LatLngLiteral;
  onPick: (point: LatLngLiteral) => void;
}) {
  const [lat, setLat] = useState(center.lat.toFixed(5));
  const [lng, setLng] = useState(center.lng.toFixed(5));
  const [error, setError] = useState("");

  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm font-semibold">Coordenadas manuales</p>
      <p className="mt-1 text-xs text-muted-foreground">
        También puedes escribir la latitud y la longitud del punto exacto.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Latitud">
          <TextInput
            type="number"
            step="0.00001"
            min="-90"
            max="90"
            value={lat}
            onChange={(event) => setLat(event.target.value)}
          />
        </Field>
        <Field label="Longitud">
          <TextInput
            type="number"
            step="0.00001"
            min="-180"
            max="180"
            value={lng}
            onChange={(event) => setLng(event.target.value)}
          />
        </Field>
      </div>
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      <GhostButton
        type="button"
        className="mt-3"
        onClick={() => {
          const parsedLat = Number(lat);
          const parsedLng = Number(lng);
          if (
            !Number.isFinite(parsedLat) ||
            !Number.isFinite(parsedLng) ||
            parsedLat < -90 ||
            parsedLat > 90 ||
            parsedLng < -180 ||
            parsedLng > 180
          ) {
            setError("Latitud entre -90 y 90; longitud entre -180 y 180.");
            return;
          }
          setError("");
          onPick({ lat: parsedLat, lng: parsedLng });
        }}
      >
        Usar estas coordenadas
      </GhostButton>
    </div>
  );
}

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
  const { provider, googleNotice, retry } = useMaps();
  const googleReady = provider === "google";

  useEffect(() => {
    if (!googleReady) return;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleReady]);

  useEffect(() => {
    if (googleReady) return;
    map.current = null;
    marker.current = null;
  }, [googleReady]);

  useEffect(() => {
    if (map.current && !value) map.current.panTo(center);
  }, [center, value]);

  useEffect(() => {
    if (marker.current) {
      marker.current.setPosition(value);
      if (value) map.current?.panTo(value);
    }
  }, [value]);

  return (
    <div className="space-y-3">
      <div className="relative h-56 w-full">
        {googleReady && <div ref={el} className="h-full w-full rounded-xl bg-muted" />}
        {provider === "osm" && <LeafletPicker center={center} value={value} onPick={onPick} />}
        {provider === null && (
          <div className="grid h-full w-full place-items-center rounded-xl bg-muted text-xs text-muted-foreground">
            Cargando mapa…
          </div>
        )}
        {googleNotice && (
          <MapNotice
            message={googleNotice}
            onRetry={retry}
            className="absolute bottom-2 left-2 right-2"
          />
        )}
      </div>
      {value && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            OpenStreetMap · {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
          </span>
          <GoogleMapsMobileLink point={value} label="Abrir punto en Google Maps" />
        </div>
      )}
      {googleNotice && (
        <ManualPoint key={`${center.lat},${center.lng}`} center={center} onPick={onPick} />
      )}
    </div>
  );
}
