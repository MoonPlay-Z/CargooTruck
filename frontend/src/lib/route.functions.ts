import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const LatLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const GATEWAY_URL = "https://connector-gateway.lovable.dev/google_maps";

export type RouteStep = { text: string; meters: number; maneuver: string };
export type RouteResult =
  { polyline: string; meters: number; seconds: number; steps: RouteStep[] } | { error: string };

export const computeRoute = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ origin: LatLng, stops: z.array(LatLng).min(1).max(10) }).parse(d),
  )
  .handler(async ({ data }): Promise<RouteResult> => {
    const lk = process.env["LOVABLE_API_KEY"],
      gk = process.env["GOOGLE_MAPS_API_KEY"];
    if (!lk || !gk) return { error: "Google Maps no está configurado." };
    const wp = (p: { lat: number; lng: number }) => ({
      location: { latLng: { latitude: p.lat, longitude: p.lng } },
    });
    const dest = data.stops[data.stops.length - 1]!;
    const res = await fetch(`${GATEWAY_URL}/routes/directions/v2:computeRoutes`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${lk}`,
        "X-Connection-Api-Key": gk,
        "Content-Type": "application/json",
        "X-Goog-FieldMask":
          "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters",
      },
      body: JSON.stringify({
        origin: wp(data.origin),
        destination: wp(dest),
        intermediates: data.stops.slice(0, -1).map(wp),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        languageCode: "es-419",
        units: "METRIC",
      }),
    });
    if (!res.ok) {
      const t = await res.text();
      console.error(`Routes ${res.status}: ${t}`);
      return { error: `No se pudo calcular la ruta (${res.status}).` };
    }
    type R = {
      routes?: {
        distanceMeters?: number;
        duration?: string;
        polyline?: { encodedPolyline?: string };
        legs?: {
          steps?: {
            distanceMeters?: number;
            navigationInstruction?: { instructions?: string; maneuver?: string };
          }[];
        }[];
      }[];
    };
    const j = (await res.json()) as R;
    const r = j.routes?.[0];
    if (!r?.polyline?.encodedPolyline || !r.duration) return { error: "No se encontró una ruta." };
    const steps = (r.legs ?? [])
      .flatMap((l) => l.steps ?? [])
      .filter((s) => s.navigationInstruction?.instructions)
      .map((s) => ({
        text: s.navigationInstruction!.instructions!,
        meters: s.distanceMeters ?? 0,
        maneuver: s.navigationInstruction!.maneuver ?? "",
      }));
    return {
      polyline: r.polyline.encodedPolyline,
      meters: r.distanceMeters ?? 0,
      seconds: parseFloat(r.duration),
      steps,
    };
  });
