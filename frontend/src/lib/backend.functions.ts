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
