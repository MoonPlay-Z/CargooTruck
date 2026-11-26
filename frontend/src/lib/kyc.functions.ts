import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const KycEntityType = z.enum([
  "CARRIER_COMPANY",
  "SHIPPER_PROFILE",
  "MEMBER",
  "VEHICLE",
  "TRAILER",
]);
const DocumentType = z.enum([
  "RIF",
  "DRIVER_LICENSE",
  "MEDICAL_CERT",
  "RCV",
  "CARGO_POLICY",
  "VEHICLE_TITLE",
  "TRAILER_TITLE",
]);
const AuditStatus = z.enum(["PENDING_REVIEW", "APPROVED", "REJECTED"]);
const DateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const DocumentView = z.object({
  documentId: z.string(),
  documentType: DocumentType,
  subject: z.object({ kind: z.string(), id: z.string() }),
  auditStatus: AuditStatus,
  s3Url: z.string(),
  issuedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
});
export type KycDocumentView = z.infer<typeof DocumentView>;

const PendingDocumentView = DocumentView.extend({
  entityType: KycEntityType,
  entityId: z.string(),
});
export type PendingKycDocumentView = z.infer<typeof PendingDocumentView>;

const CompanyDocuments = z.object({
  entityType: KycEntityType,
  entityId: z.string(),
  documents: z.array(DocumentView),
});
export type CompanyDocumentsView = z.infer<typeof CompanyDocuments>;

const SessionActor = z.object({
  userId: z.string(),
  globalRole: z.string(),
  companyId: z.string().nullable(),
});

const RegisterCompanyDocumentInput = z.object({
  documentType: DocumentType,
  contentType: z.string().min(1),
  issuedAt: DateOnly.optional(),
  expiresAt: DateOnly.optional(),
});
export type RegisterCompanyDocumentInputType = z.infer<typeof RegisterCompanyDocumentInput>;

const ReviewInput = z.object({
  documentId: z.string(),
  decision: z.enum(["APPROVED", "REJECTED"]),
  rejectionReason: z.string().max(500).optional(),
});
export type ReviewKycDocumentInput = z.infer<typeof ReviewInput>;

const ApproveInput = z.object({
  entityType: KycEntityType,
  entityId: z.string().min(1),
});
export type ApproveKycEntityInput = z.infer<typeof ApproveInput>;

async function requireAccessToken(): Promise<string> {
  const { getCookie } = await import("@tanstack/react-start/server");
  const accessToken = getCookie("srv_access_token");
  if (!accessToken) throw new Error("Inicia sesión para gestionar el KYC.");
  return accessToken;
}

/**
 * El `entityId` y el `entityType` se derivan SIEMPRE de `/auth/me` en el
 * servidor: el cliente nunca puede elegir el tenant del documento.
 */
async function resolveOwnEntity(
  token: string,
): Promise<{ entityType: "CARRIER_COMPANY" | "SHIPPER_PROFILE"; entityId: string }> {
  const { backendGet } = await import("./backend-api.server");
  const actor = SessionActor.parse(await backendGet("/auth/me", token));
  if (!actor.companyId) {
    throw new Error("Tu sesión no tiene una empresa asociada.");
  }
  return {
    entityType: actor.globalRole === "SHIPPER" ? "SHIPPER_PROFILE" : "CARRIER_COMPANY",
    entityId: actor.companyId,
  };
}

/** Documentos de la empresa del usuario autenticado. */
export const listMyCompanyDocuments = createServerFn({ method: "GET" }).handler(async () => {
  const { backendGet } = await import("./backend-api.server");
  const token = await requireAccessToken();
  const entity = await resolveOwnEntity(token);
  const query = new URLSearchParams({
    entityType: entity.entityType,
    entityId: entity.entityId,
  });
  const documents = z
    .array(DocumentView)
    .parse(await backendGet(`/iam-kyc/documents?${query.toString()}`, token));
  return CompanyDocuments.parse({ ...entity, documents });
});

/** Registra el documento y devuelve la URL prefirmada para subir el binario. */
export const registerCompanyDocument = createServerFn({ method: "POST" })
  .inputValidator((input) => RegisterCompanyDocumentInput.parse(input))
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const entity = await resolveOwnEntity(token);
    const response = await backendPost("/iam-kyc/documents", { ...entity, ...data }, token);
    return z
      .object({
        documentId: z.string(),
        auditStatus: AuditStatus,
        uploadUrl: z.string(),
        publicUrl: z.string(),
      })
      .parse(response);
  });

/** Cola de documentos PENDING_REVIEW (sólo ADMIN en el backend). */
export const listPendingKycDocuments = createServerFn({ method: "GET" }).handler(async () => {
  const { backendGet } = await import("./backend-api.server");
  const token = await requireAccessToken();
  return z.array(PendingDocumentView).parse(await backendGet("/admin/kyc/documents", token));
});

/** Aprueba o rechaza un documento pendiente. */
export const reviewKycDocument = createServerFn({ method: "POST" })
  .inputValidator((input) => ReviewInput.parse(input))
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const response = await backendPost("/admin/kyc/documents/review", data, token);
    return z
      .object({
        documentId: z.string(),
        auditStatus: z.enum(["APPROVED", "REJECTED"]),
        reviewedBy: z.string(),
      })
      .parse(response);
  });

/** Aprueba el KYC de una entidad (exige documentos APPROVED y vigentes). */
export const approveKycEntity = createServerFn({ method: "POST" })
  .inputValidator((input) => ApproveInput.parse(input))
  .handler(async ({ data }) => {
    const { backendPost } = await import("./backend-api.server");
    const token = await requireAccessToken();
    const response = await backendPost("/admin/kyc/approve", data, token);
    return z
      .object({
        entityType: KycEntityType,
        entityId: z.string(),
        status: z.string(),
        alreadyVerified: z.boolean(),
      })
      .parse(response);
  });
