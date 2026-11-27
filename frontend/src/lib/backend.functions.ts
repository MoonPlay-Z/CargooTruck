import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Cedula = z.string().regex(/^[VE][0-9]{6,9}$/);
const Plate = z.string().regex(/^[A-Z0-9]{5,10}$/);
const Decimal = z.string().regex(/^\d+(?:\.\d{1,2})?$/);
const LicenseGrade = z.enum(["3ER_GRADO", "4TO_GRADO", "5TO_GRADO", "TITULO_SUPERIOR"]);
const BodyType = z.enum(["CAVA", "PLATAFORMA", "GRANELERO", "CHUTO", "350", "NPR", "GANDOLA"]);

const VehicleDraft = z.object({
  plate: Plate,
  bodyType: BodyType,
  maxWeightKg: Decimal,
  maxVolumeM3: Decimal,
  requiredLicenseGrade: LicenseGrade,
  isTractor: z.boolean().optional(),
});

const RegisterFreelanceInput = z.object({
  cedula: Cedula,
  email: z.email(),
  password: z.string().min(10),
  phone: z.string().optional(),
  legalName: z.string().min(2).optional(),
  lookupId: z.string().min(8).optional(),
  licenseGrade: LicenseGrade,
  vehicle: VehicleDraft.optional(),
});

const RegisterTransportCompanyInput = z.object({
  rif: z.string().regex(/^[VEJGPC][0-9]{9}$/),
  legalName: z.string().min(2),
  ownerCedula: Cedula,
  ownerEmail: z.email(),
  ownerPassword: z.string().min(10),
  ownerPhone: z.string().optional(),
});
const RegisterShipperInput = z.object({
  rif: z.string().regex(/^[VEJGPC][0-9]{9}$/),
  legalName: z.string().min(2),
  ownerCedula: Cedula,
  email: z.email(),
  password: z.string().min(10),
  phone: z.string().optional(),
});

const LookupIntent = z.object({ nonce: z.string().min(8), expiresAt: z.number() });
const IdentityLookup = z.object({
  lookupId: z.string().min(8),
  expiresAt: z.number(),
  identity: z.object({ fullName: z.string().nullable() }),
});
const FreelanceRegistration = z.object({
  companyRif: z.string(),
  cedula: z.string(),
  ownerMemberId: z.string(),
  driverMemberId: z.string(),
  vehiclePlate: z.string().nullable(),
  identitySource: z.string(),
});
const TransportCompanyRegistration = z.object({
  companyRif: z.string(),
  ownerCedula: z.string(),
  ownerMemberId: z.string(),
});
const ShipperRegistration = z.object({
  shipperRif: z.string(),
  userCedula: z.string(),
});
const CompanyRifVerification = z.object({
  rif: z.string(),
  valid: z.literal(true),
});
const HealthResponse = z.object({ status: z.literal("ok"), service: z.string() });
const AuthActor = z.object({
  userId: z.string(),
  globalRole: z.enum(["SHIPPER", "CARRIER_MEMBER", "ADMIN"]),
  companyId: z.string().nullable(),
  companyRoles: z.array(z.enum(["COMPANY_OWNER", "FLEET_DISPATCHER", "COMPANY_DRIVER"])),
  memberIds: z.array(z.string()),
  traceId: z.string().optional(),
});
const LoginResponse = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal("Bearer"),
  expiresIn: z.number().positive(),
  actor: AuthActor.omit({ traceId: true }),
});

const LoginInput = z.object({
  identifier: z.string().trim().min(1),
  password: z.string().min(1),
  companyRif: z.string().trim().optional(),
});

export const getBackendHealth = createServerFn({ method: "GET" }).handler(async () => {
  const { backendGet } = await import("./backend-api.server");
  return HealthResponse.parse(await backendGet("/health"));
});

export const issueIdentityIntent = createServerFn({ method: "POST" }).handler(async () => {
  const { backendPost } = await import("./backend-api.server");
  return LookupIntent.parse(await backendPost("/identity/intent"));
});

export const lookupIdentity = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        cedula: Cedula,
        nonce: z.string().min(8),
        captchaToken: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    return IdentityLookup.parse(await backendPost("/identity/lookup", data));
  });

export const registerFreelanceCarrier = createServerFn({ method: "POST" })
  .inputValidator((input) => RegisterFreelanceInput.parse(input))
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    return FreelanceRegistration.parse(await backendPost("/iam-kyc/freelance", data));
  });

export const registerTransportCompany = createServerFn({ method: "POST" })
  .inputValidator((input) => RegisterTransportCompanyInput.parse(input))
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    return TransportCompanyRegistration.parse(
      await backendPost("/iam-kyc/transport-company", data),
    );
  });

export const registerShipper = createServerFn({ method: "POST" })
  .inputValidator((input) => RegisterShipperInput.parse(input))
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    return ShipperRegistration.parse(await backendPost("/iam-kyc/shipper", data));
  });

export const verifyCompanyRif = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ rif: z.string().regex(/^[VEJGPC][0-9]{9}$/) }).parse(input))
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    return CompanyRifVerification.parse(await backendPost("/iam-kyc/verify-rif", data));
  });

export const loginToBackend = createServerFn({ method: "POST" })
  .inputValidator((input) => LoginInput.parse(input))
  .handler(async ({ data }) => {
    const { BackendApiError, backendPost } = await import("./backend-api.server");
    let response: unknown;
    try {
      response = await backendPost("/auth/login", data);
    } catch (error) {
      if (error instanceof BackendApiError && error.code === "COMPANY_SELECTION_REQUIRED") {
        const companyRifs = error.details?.["companyRifs"];
        return {
          requiresCompanySelection: true as const,
          companyRifs: z.array(z.string()).parse(companyRifs),
        };
      }
      throw error;
    }

    const session = LoginResponse.parse(response);
    const { setCookie } = await import("@tanstack/react-start/server");
    setCookie("srv_access_token", session.accessToken, {
      httpOnly: true,
      secure: process.env["NODE_ENV"] === "production",
      sameSite: "lax",
      path: "/",
      maxAge: session.expiresIn,
    });

    return { requiresCompanySelection: false as const, actor: session.actor };
  });

export const getBackendSession = createServerFn({ method: "GET" }).handler(async () => {
  const { getCookie, deleteCookie } = await import("@tanstack/react-start/server");
  const accessToken = getCookie("srv_access_token");
  if (!accessToken) return null;

  const { BackendApiError, backendGet } = await import("./backend-api.server");
  try {
    return AuthActor.parse(await backendGet("/auth/me", accessToken));
  } catch (error) {
    if (error instanceof BackendApiError && error.status === 401) {
      deleteCookie("srv_access_token", { path: "/" });
      return null;
    }
    throw error;
  }
});

export const logoutFromBackend = createServerFn({ method: "POST" }).handler(async () => {
  const { deleteCookie } = await import("@tanstack/react-start/server");
  deleteCookie("srv_access_token", { path: "/" });
  return { ok: true };
});

// --- Flota ---

export const addVehicleToFleet = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        plate: Plate,
        bodyType: BodyType,
        maxWeightKg: Decimal,
        maxVolumeM3: Decimal,
        requiredLicenseGrade: LicenseGrade,
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z.object({ plate: z.string() }).parse(await backendPost("/fleet/vehicles", data, token));
  });

export const addMemberToFleet = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        cedula: Cedula,
        email: z.email(),
        password: z.string().min(10),
        phone: z.string().optional(),
        companyRole: z.enum(["COMPANY_OWNER", "FLEET_DISPATCHER", "COMPANY_DRIVER"]),
        licenseGrade: LicenseGrade.optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .object({ memberId: z.string() })
      .parse(await backendPost("/fleet/members", data, token));
  });

// --- Viajes ---

const GeoPoint = z.object({ lat: z.number(), lng: z.number() });

export const createOneWayTrip = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        origin: GeoPoint,
        destination: GeoPoint,
        routeCorridor: z.array(GeoPoint).min(2),
        startAt: z.string(),
        originalEta: z.string(),
        shipmentRequestId: z.string().optional(),
        vehiclePlate: Plate.optional(),
        driverId: z.string().uuid().optional(),
        trailerPlate: Plate.optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z.object({ tripId: z.string() }).parse(await backendPost("/trips/one-way", data, token));
  });

export const assignFleetUnit = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        tripId: z.string().uuid(),
        vehiclePlate: Plate,
        driverId: z.string().uuid().optional(),
        trailerPlate: Plate.optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .object({ assignmentId: z.string() })
      .parse(await backendPost("/fleet-dispatch/assign", data, token));
  });

export const reportTripStop = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        tripId: z.string().uuid(),
        code: z.enum([
          "REFUELING",
          "MEAL_BREAK",
          "MANDATORY_REST",
          "MINOR_MECHANICAL",
          "CHECKPOINT_INSPECTION",
          "OTHER",
          "ROAD_CLOSURE",
        ]),
        location: GeoPoint,
        estimatedDurationMin: z.number().int().min(0).max(10080).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    const { tripId, ...body } = data;
    await backendPost(`/trips/${tripId}/stops`, body, token);
    return { ok: true as const };
  });

export const resumeTripFromPause = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ tripId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    await backendPost(`/trips/${data.tripId}/resume`, {}, token);
    return { ok: true as const };
  });

export const reportSecurityThreat = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        tripId: z.string().uuid(),
        level: z.enum([
          "SUSPICIOUS_ACTIVITY",
          "ROBBERY_ATTEMPT",
          "ROBBERY_IN_PROGRESS",
          "ATTACK_CRITICAL",
        ]),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        silentMode: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    await backendPost("/security/threats", data, token);
    return { ok: true as const };
  });

// --- Reservas y Escrow ---

export const confirmBackhaulBooking = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        shipmentRequestId: z.string().min(1),
        tripId: z.string().min(1),
        confirmationMode: z.enum(["UNIT_ASSIGNED", "FLEET_POOL"]),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .object({
        bookingId: z.string(),
        bookingStatus: z.string(),
        receiverPin: z.string().optional(),
      })
      .parse(await backendPost("/bookings/confirm", data, token));
  });

export const withdrawCarrierBalance = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ amountUsd: Decimal }).parse(input))
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    await backendPost("/bookings/withdraw", data, token);
    return { ok: true as const };
  });

export const completeDeliveryWithPod = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        bookingId: z.string().min(1),
        signedGuideS3Url: z.string().min(1),
        receiverPin: z.string().regex(/^[0-9]{6}$/),
        receiverName: z.string().min(2),
        receiverPhotoUrl: z.string().min(1),
        deliveryLat: z.number().min(-90).max(90),
        deliveryLng: z.number().min(-180).max(180),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .object({
        bookingId: z.string(),
        finalPayoutUsd: z.string(),
        alreadyCompleted: z.boolean(),
        returnMode: z.enum(["ROUND_TRIP_CONTRACTED", "DISPONIBLE_RETORNO"]).optional(),
      })
      .parse(await backendPost("/bookings/complete", data, token));
  });

export const updateReturnPreferences = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        acceptsExtendedDetours: z.boolean(),
        maxDetourKm: Decimal,
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .object({
        ok: z.boolean(),
        acceptsExtendedDetours: z.boolean().optional(),
        maxDetourKm: z.string().optional(),
      })
      .parse(await backendPost("/fleet/return-preferences", data, token));
  });

// --- Espacio compartido en ruta (LTL) ---

export const setTripSharedSpace = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        tripId: z.string().uuid(),
        enabled: z.boolean(),
        availableWeightKg: Decimal.optional(),
        availableVolumeM3: Decimal.optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    const { tripId, ...body } = data;
    await backendPost(`/trips/${tripId}/shared-space`, body, token);
    return { ok: true as const };
  });

export const requestTripSharedSpace = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        tripId: z.string().uuid(),
        origin: GeoPoint,
        destination: GeoPoint,
        originAddress: z.string().optional(),
        destinationAddress: z.string().optional(),
        productType: z.string().min(2),
        quantity: z.number().int().min(1),
        weightKg: Decimal,
        volumeM3: Decimal.optional(),
        offeredPriceUsd: Decimal,
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    const { tripId, ...body } = data;
    return z
      .object({ requestId: z.string() })
      .parse(await backendPost(`/trips/${tripId}/shared-space/request`, body, token));
  });

const SharedSpaceRequestItem = z.object({
  id: z.string(),
  tripId: z.string(),
  shipperId: z.string(),
  shipperName: z.string().nullable(),
  originAddress: z.string().nullable(),
  destinationAddress: z.string().nullable(),
  productType: z.string(),
  quantity: z.number(),
  weightKg: z.string(),
  volumeM3: z.string().nullable(),
  offeredPriceUsd: z.string(),
  status: z.string(),
  createdAt: z.string(),
});
export type SharedSpaceRequestView = z.infer<typeof SharedSpaceRequestItem>;

export const listTripSharedSpaceRequests = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ tripId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendGet } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .array(SharedSpaceRequestItem)
      .parse(await backendGet(`/trips/${data.tripId}/shared-space/requests`, token));
  });

export const respondTripSharedSpace = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        requestId: z.string().uuid(),
        decision: z.enum(["ACCEPTED", "REJECTED"]),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .object({ ok: z.boolean(), status: z.string() })
      .parse(await backendPost("/trips/shared-space/respond", data, token));
  });

// --- Negociación de tarifas ---

const TariffNegotiationItem = z.object({
  id: z.string(),
  shipmentRequestId: z.string(),
  proposerRole: z.string(),
  proposerId: z.string(),
  proposedPriceUsd: z.string(),
  note: z.string().nullable(),
  status: z.string(),
  createdAt: z.string(),
});
export type TariffNegotiationView = z.infer<typeof TariffNegotiationItem>;

export const proposeTariffNegotiation = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        shipmentRequestId: z.string().min(1),
        proposedPriceUsd: Decimal,
        note: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    const { shipmentRequestId, ...body } = data;
    return z
      .object({ negotiationId: z.string() })
      .parse(await backendPost(`/shipments/${shipmentRequestId}/negotiate`, body, token));
  });

export const listTariffNegotiations = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ shipmentRequestId: z.string().min(1) }).parse(input))
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendGet } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .array(TariffNegotiationItem)
      .parse(await backendGet(`/shipments/${data.shipmentRequestId}/negotiations`, token));
  });

export const respondTariffNegotiation = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        negotiationId: z.string().min(1),
        decision: z.enum(["ACCEPTED", "REJECTED"]),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getCookie } = await import("@tanstack/react-start/server");
    const { backendPost } = await import("./backend-api.server");
    const token = getCookie("srv_access_token");
    if (!token) throw new Error("No hay sesión activa.");
    return z
      .object({
        ok: z.boolean(),
        status: z.string(),
        updatedPriceUsd: z.string().optional(),
      })
      .parse(await backendPost("/shipments/negotiations/respond", data, token));
  });
