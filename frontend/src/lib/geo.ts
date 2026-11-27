export function googleMapsPointUrl(point: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`;
}

export function googleMapsDirectionsUrl(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  waypoints?: readonly { lat: number; lng: number }[],
): string {
  const params = new URLSearchParams({
    api: "1",
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    travelmode: "driving",
  });
  if (waypoints && waypoints.length > 0) {
    params.set("waypoints", waypoints.map((w) => `${w.lat},${w.lng}`).join("|"));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

// Distancia en km entre dos puntos (fórmula de Haversine).
export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371,
    r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat),
    dLng = r(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const CITY_POS: Record<string, { lat: number; lng: number }> = {
  Caracas: { lat: 10.4806, lng: -66.9036 },
  Maracay: { lat: 10.2469, lng: -67.5958 },
  Valencia: { lat: 10.162, lng: -68.0077 },
  "San Carlos": { lat: 9.6612, lng: -68.5827 },
  Barquisimeto: { lat: 10.0647, lng: -69.3301 },
  "Puerto Cabello": { lat: 10.4731, lng: -68.0125 },
  Acarigua: { lat: 9.5545, lng: -69.1956 },
  Barinas: { lat: 8.6226, lng: -70.2075 },
  Mérida: { lat: 8.5897, lng: -71.1561 },
  Maracaibo: { lat: 10.6427, lng: -71.6125 },
  "Puerto La Cruz": { lat: 10.2135, lng: -64.6328 },
  Barcelona: { lat: 10.1363, lng: -64.6862 },
  Maturín: { lat: 9.7457, lng: -63.1832 },
};
export const liveVehicles = [
  {
    plate: "A12BC3D",
    driver: "Luis Pérez",
    lat: 9.95,
    lng: -68.9,
    speed: 72,
    heading: "Este",
    status: "En ruta",
    next: "Valencia",
  },
  {
    plate: "B45KL9M",
    driver: "María Gómez",
    lat: 10.3,
    lng: -67.4,
    speed: 0,
    heading: "—",
    status: "Parado",
    next: "Caracas",
  },
  {
    plate: "C78PQ2R",
    driver: "José Ramírez",
    lat: 10.25,
    lng: -68.4,
    speed: 64,
    heading: "Oeste",
    status: "En ruta",
    next: "Barquisimeto",
  },
  {
    plate: "D90ST4U",
    driver: "Ana Torres",
    lat: 10.45,
    lng: -67.2,
    speed: 55,
    heading: "Este",
    status: "En ruta",
    next: "Caracas",
  },
];
