/**
 * Tipos estructurales MÍNIMOS del SDK de Google Maps.
 * El proyecto no instala `@types/google.maps`; sólo se describen los miembros
 * que realmente usan `LiveMap` y `MapPicker`. Evita `any` sin acoplarse al SDK.
 */

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export interface MapVehicle extends LatLngLiteral {
  id: string;
  plate: string;
  speed: number;
  heading: number | null;
  updatedAt?: string;
  driverName?: string | null;
  bodyType?: string;
  availabilityLabel?: string;
  tripPhaseLabel?: string;
  markerKind?: "TRUCK" | "OFFICE";
  officeName?: string | null;
}

export interface MapsLatLng {
  lat(): number;
  lng(): number;
}

export interface MapsMouseEvent {
  latLng: MapsLatLng;
}

/** `map` se pasa sin inspeccionar: el SDK acepta la instancia o `null`. */
export type MapsMapRef = unknown | null;

export interface MapsPolyline {
  setMap(map: MapsMapRef): void;
}

export interface MapsLayer {
  setMap(map: MapsMapRef): void;
}

export interface MapsMarker {
  setMap(map: MapsMapRef): void;
  setPosition(position: LatLngLiteral | null): void;
  setTitle(title: string): void;
  setIcon(icon: unknown): void;
  addListener(event: string, handler: (event: MapsMouseEvent) => void): void;
}

export interface MapsMap {
  fitBounds(bounds: unknown, padding?: number): void;
  panTo(position: LatLngLiteral): void;
  getZoom(): number;
  setZoom(zoom: number): void;
  addListener(event: string, handler: (event: MapsMouseEvent) => void): void;
}

export interface MapsLatLngBounds {
  extend(point: LatLngLiteral): void;
}

export interface MapsNamespace {
  maps: {
    Map: new (element: HTMLElement, options: Record<string, unknown>) => MapsMap;
    Marker: new (options: Record<string, unknown>) => MapsMarker;
    Polyline: new (options: Record<string, unknown>) => MapsPolyline;
    TrafficLayer: new () => MapsLayer;
    LatLngBounds: new () => MapsLatLngBounds;
    SymbolPath: { CIRCLE: number };
  };
}

declare global {
  interface Window {
    __initSrvMap?: () => void;
    /** Google invoca este callback cuando la clave es rechazada (referrer, cuota, API desactivada). */
    gm_authFailure?: () => void;
    google?: MapsNamespace;
  }
}
