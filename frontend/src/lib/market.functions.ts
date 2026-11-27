import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Decimal = z.string().regex(/^\d+(?:\.\d{1,2})?$/);
const Point = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
const BodyType = z.enum(["CAVA", "PLATAFORMA", "GRANELERO", "CHUTO", "350", "NPR", "GANDOLA"]);
const TripModality = z.enum(["ONE_WAY", "ROUND_TRIP"]);
const ShipmentView = z.object({
  id: z.string(),
  origin: Point,
  destination: Point,
  requiredBodyType: z.string(),
  weightKg: Decimal,
  volumeM3: Decimal.nullable(),
  pickupWindowStart: z.string(),
  pickupWindowEnd: z.string(),
  offeredPriceUsd: Decimal,
  status: z.string(),
  matchedTripId: z.string().nullable(),
  tripModality: TripModality.optional(),
  shipperName: z.string().nullable().optional(),
  originAddress: z.string().nullable().optional(),
  destinationAddress: z.string().nullable().optional(),
  productType: z.string().nullable().optional(),
  cargoQuantity: z.number().nullable().optional(),
  allowSharedSpace: z.boolean().optional(),
});

export type MarketShipment = z.infer<typeof ShipmentView>;

const CreateShipmentInput = z.object({
  origin: Point,
  destination: Point,
  requiredBodyType: BodyType,
  weightKg: Decimal,
  volumeM3: Decimal.optional(),
  pickupWindowStart: z.string().datetime(),
  pickupWindowEnd: z.string().datetime(),
  offeredPriceUsd: Decimal,
  tripModality: TripModality.optional(),
  originAddress: z.string().optional(),
  destinationAddress: z.string().optional(),
  productType: z.string().optional(),
  cargoQuantity: z.number().int().min(1).optional(),
  allowSharedSpace: z.boolean().optional(),
});
const CreateShipmentResponse = z.object({
  shipmentRequestId: z.string(),
  offeredPriceUsd: Decimal,
});

async function requireAccessToken(): Promise<string> {
  const { getCookie } = await import("@tanstack/react-start/server");
  const accessToken = getCookie("srv_access_token");
  if (!accessToken) throw new Error("Inicia sesión para consultar el mercado.");
  return accessToken;
}

export const createShipment = createServerFn({ method: "POST" })
  .inputValidator((input) => CreateShipmentInput.parse(input))
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    const token = await requireAccessToken();
    return CreateShipmentResponse.parse(await backendPost("/shipments", data, token));
  });

export const listShipments = createServerFn({ method: "GET" }).handler(async () => {
  const { backendGet } = await import("./backend-api.server");
  const token = await requireAccessToken();
  return z.array(ShipmentView).parse(await backendGet("/shipments", token));
});
