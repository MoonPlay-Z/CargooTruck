import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import {
  Card,
  Field,
  GhostButton,
  PrimaryButton,
  SelectInput,
  TextInput,
} from "@/components/app/Field";
import {
  approveKycEntity,
  listPendingKycDocuments,
  reviewKycDocument,
  type ApproveKycEntityInput,
  type ReviewKycDocumentInput,
} from "@/lib/kyc.functions";

export const Route = createFileRoute("/app/kyc")({ component: Kyc });

const ENTITY_TYPES = [
  "CARRIER_COMPANY",
  "SHIPPER_PROFILE",
  "MEMBER",
  "VEHICLE",
  "TRAILER",
] as const;
type EntityType = (typeof ENTITY_TYPES)[number];

const TYPE_LABELS: Record<string, string> = {
  CARRIER_COMPANY: "Empresa transportista",
  SHIPPER_PROFILE: "Industria",
  MEMBER: "Miembro",
  VEHICLE: "Vehículo",
  TRAILER: "Remolque",
};

const DOC_LABELS: Record<string, string> = {
  RIF: "RIF",
  CARGO_POLICY: "Póliza de carga",
  DRIVER_LICENSE: "Licencia de conducir",
  MEDICAL_CERT: "Certificado médico",
  RCV: "RCV",
  VEHICLE_TITLE: "Título del vehículo",
  TRAILER_TITLE: "Título del remolque",
};

function message(error: unknown): string {
  return error instanceof Error ? error.message : "No se pudo completar la operación.";
}

function Kyc() {
  const queryClient = useQueryClient();
  const listPending = useServerFn(listPendingKycDocuments);
  const review = useServerFn(reviewKycDocument);
  const approve = useServerFn(approveKycEntity);

  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [entityType, setEntityType] = useState<EntityType>("CARRIER_COMPANY");
  const [entityId, setEntityId] = useState("");

  const pending = useQuery({
    queryKey: ["kyc-pending"],
    queryFn: () => listPending(),
  });

  const reviewMutation = useMutation({
    mutationFn: (input: ReviewKycDocumentInput) => review({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["kyc-pending"] });
      toast.success("Revisión registrada");
    },
    onError: (error) => toast.error(message(error)),
  });

  const approveMutation = useMutation({
    mutationFn: (input: ApproveKycEntityInput) => approve({ data: input }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["kyc-pending"] });
      toast.success(`KYC ${result.status}`);
    },
    onError: (error) => toast.error(message(error)),
  });

  return (
    <>
      <PageHeader eyebrow="Admin" title="Aprobación KYC" />
      <p className="-mt-4 mb-6 max-w-2xl text-sm text-muted-foreground">
        Solo se aprueba con todos los documentos obligatorios aprobados y vigentes. Verificación
        externa no equivale a KYC aprobado.
      </p>

      <h2 className="font-display text-lg font-semibold">Documentos pendientes de revisión</h2>
      {pending.isLoading && (
        <p className="mt-3 text-sm text-muted-foreground">Consultando la cola del backend…</p>
      )}
      {pending.isError && (
        <Card role="alert" className="mt-3 text-sm text-destructive">
          {message(pending.error)}
        </Card>
      )}
      {pending.data?.length === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          No hay documentos pendientes de revisión.
        </p>
      )}
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        {pending.data?.map((doc) => {
          const reason = reasons[doc.documentId] ?? "";
          return (
            <Card key={doc.documentId}>
              <p className="text-xs text-muted-foreground">
                {TYPE_LABELS[doc.entityType] ?? doc.entityType} ·{" "}
                <span className="font-mono">{doc.entityId}</span>
              </p>
              <div className="mt-1 flex items-start justify-between gap-2">
                <p className="font-display text-lg font-semibold">
                  {DOC_LABELS[doc.documentType] ?? doc.documentType}
                </p>
                <StatusBadge status={doc.auditStatus} />
              </div>
              <Field label="Motivo (obligatorio para rechazar)">
                <TextInput
                  value={reason}
                  placeholder="Documento ilegible, vencido…"
                  onChange={(event) =>
                    setReasons({ ...reasons, [doc.documentId]: event.target.value })
                  }
                />
              </Field>
              <div className="mt-4 flex gap-2">
                <GhostButton
                  className="flex-1"
                  disabled={reason.trim() === "" || reviewMutation.isPending}
                  onClick={() =>
                    reviewMutation.mutate({
                      documentId: doc.documentId,
                      decision: "REJECTED",
                      rejectionReason: reason.trim(),
                    })
                  }
                >
                  Rechazar
                </GhostButton>
                <PrimaryButton
                  className="flex-1"
                  disabled={reviewMutation.isPending}
                  onClick={() =>
                    reviewMutation.mutate({
                      documentId: doc.documentId,
                      decision: "APPROVED",
                    })
                  }
                >
                  Aprobar
                </PrimaryButton>
              </div>
            </Card>
          );
        })}
      </div>

      <h2 className="mt-8 font-display text-lg font-semibold">Aprobar KYC de una entidad</h2>
      <Card className="mt-3">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo de entidad">
            <SelectInput
              value={entityType}
              options={ENTITY_TYPES}
              onChange={(event) => setEntityType(event.target.value as EntityType)}
            />
          </Field>
          <Field label="Identificador (RIF, placa o UUID de miembro)">
            <TextInput
              value={entityId}
              placeholder="V300542847"
              onChange={(event) => setEntityId(event.target.value)}
            />
          </Field>
        </div>
        <PrimaryButton
          className="mt-4"
          disabled={entityId.trim() === "" || approveMutation.isPending}
          onClick={() =>
            approveMutation.mutate({
              entityType,
              entityId: entityId.trim(),
            })
          }
        >
          Aprobar KYC
        </PrimaryButton>
        {approveMutation.data && (
          <p className="mt-3 text-sm text-success">
            {approveMutation.data.entityId} → {approveMutation.data.status}
            {approveMutation.data.alreadyVerified ? " (ya estaba verificado)" : ""}
          </p>
        )}
        {approveMutation.isError && (
          <p className="mt-3 text-sm text-destructive">{message(approveMutation.error)}</p>
        )}
      </Card>
    </>
  );
}
