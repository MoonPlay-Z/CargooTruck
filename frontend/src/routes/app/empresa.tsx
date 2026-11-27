import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Building2, Upload } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Card, Field, GhostButton, PrimaryButton, TextInput } from "@/components/app/Field";
import { MapPicker } from "@/components/app/MapPicker";
import { getBackendSession } from "@/lib/backend.functions";
import { getTrackingDirectory, updateCarrierOffice } from "@/lib/operations.functions";
import {
  listMyCompanyDocuments,
  registerCompanyDocument,
  type KycDocumentView,
  type RegisterCompanyDocumentInputType,
} from "@/lib/kyc.functions";

export const Route = createFileRoute("/app/empresa")({ component: Empresa });

const CARRIER_DOCS = ["RIF", "CARGO_POLICY"] as const;
const SHIPPER_DOCS = ["RIF"] as const;
type RequiredDoc = (typeof CARRIER_DOCS)[number];

const DOC_LABELS: Record<string, string> = {
  RIF: "RIF de la empresa",
  CARGO_POLICY: "Póliza de carga",
};

function message(error: unknown): string {
  return error instanceof Error ? error.message : "No se pudo completar la operación.";
}

function Empresa() {
  const queryClient = useQueryClient();
  const list = useServerFn(listMyCompanyDocuments);
  const session = useServerFn(getBackendSession);
  const register = useServerFn(registerCompanyDocument);
  const fetchTracking = useServerFn(getTrackingDirectory);
  const saveOffice = useServerFn(updateCarrierOffice);

  const [officeAddress, setOfficeAddress] = useState("");
  const [officePoint, setOfficePoint] = useState<{ lat: number; lng: number } | null>(null);
  const [officeBusy, setOfficeBusy] = useState(false);

  const docsQuery = useQuery({
    queryKey: ["kyc-documents", "company"],
    queryFn: () => list(),
  });
  const sessionQuery = useQuery({
    queryKey: ["backend-session", "empresa"],
    queryFn: () => session(),
  });
  const trackingQuery = useQuery({
    queryKey: ["tracking-directory", "empresa"],
    queryFn: () => fetchTracking(),
  });

  useEffect(() => {
    const rif = docsQuery.data?.entityId;
    if (!rif || !trackingQuery.data?.offices) return;
    const mine = trackingQuery.data.offices.find((o) => o.companyRif === rif);
    if (mine) {
      setOfficeAddress(mine.officeAddress ?? "");
      setOfficePoint(mine.location);
    }
  }, [docsQuery.data?.entityId, trackingQuery.data?.offices]);

  const upload = useMutation({
    mutationFn: (input: RegisterCompanyDocumentInputType) => register({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["kyc-documents"] });
      toast.success("Documento enviado a revisión");
    },
    onError: (error) => toast.error(message(error)),
  });

  const entityType = docsQuery.data?.entityType;
  const required: readonly RequiredDoc[] =
    entityType === "SHIPPER_PROFILE" ? SHIPPER_DOCS : CARRIER_DOCS;
  const documents: readonly KycDocumentView[] = docsQuery.data?.documents ?? [];
  const latest = (type: string): KycDocumentView | undefined =>
    documents.filter((d) => d.documentType === type).slice(-1)[0];
  const allApproved =
    documents.length > 0 && required.every((type) => latest(type)?.auditStatus === "APPROVED");

  const handleFile = (type: RequiredDoc, file: File | undefined): void => {
    if (!file) return;
    upload.mutate({
      documentType: type,
      contentType: file.type || "application/octet-stream",
    });
  };

  return (
    <>
      <PageHeader
        eyebrow="Mi empresa"
        title="Datos y verificación"
        actions={
          <Link
            to="/app/flota"
            className="rounded-xl border bg-card px-4 py-2.5 text-sm font-medium"
          >
            Ver miembros
          </Link>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <h2 className="font-display text-lg font-semibold">Datos de la empresa</h2>
            <StatusBadge status={allApproved ? "APPROVED" : "PENDING_REVIEW"} />
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="RIF">
              <TextInput value={docsQuery.data?.entityId ?? "—"} disabled />
            </Field>
            <Field label="Tipo de perfil">
              <TextInput value={entityType ?? "—"} disabled />
            </Field>
            <Field label="Usuario">
              <TextInput value={sessionQuery.data?.userId ?? "—"} disabled />
            </Field>
            <Field label="Rol global">
              <TextInput value={sessionQuery.data?.globalRole ?? "—"} disabled />
            </Field>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Estos datos provienen de la sesión del backend. La aprobación final del KYC la realiza
            un administrador desde «Aprobación KYC».
          </p>
        </Card>

        <Card>
          <h2 className="font-display text-lg font-semibold">Documentos KYC</h2>
          {docsQuery.isLoading && (
            <p className="mt-4 text-sm text-muted-foreground">
              Consultando documentos en el backend…
            </p>
          )}
          {docsQuery.isError && (
            <Card role="alert" className="mt-4 text-sm text-destructive">
              {message(docsQuery.error)}
            </Card>
          )}
          <ul className="mt-4 divide-y">
            {required.map((type) => {
              const doc = latest(type);
              return (
                <li
                  key={type}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{DOC_LABELS[type] ?? type}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <StatusBadge status={doc?.auditStatus ?? "PENDING_REVIEW"} />
                      {!doc && <span className="text-xs text-muted-foreground">Sin documento</span>}
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium hover:bg-muted">
                    <Upload className="size-3.5" />
                    {doc?.auditStatus === "REJECTED" ? "Reemplazar" : "Subir"}
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      className="sr-only"
                      disabled={upload.isPending}
                      onChange={(event) => handleFile(type, event.target.files?.[0])}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
          {upload.isPending && (
            <p className="mt-3 text-xs text-muted-foreground">Registrando documento…</p>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            En desarrollo el adaptador de almacenamiento es <code>NullObjectStoragePort</code>: se
            registra el documento y su URL prefirmada, pero el binario no se persiste aún.
          </p>
        </Card>
      </div>

      {entityType !== "SHIPPER_PROFILE" && (
        <Card className="mt-6">
          <div className="mb-3 flex items-center gap-2">
            <Building2 className="size-4" />
            <h2 className="font-display text-lg font-semibold">Oficina física (opcional)</h2>
          </div>
          <p className="mb-4 text-xs text-muted-foreground">
            Si tu empresa transportista tiene una sede u oficina física, marca su ubicación para que
            aparezca en el mapa de rastreo.
          </p>
          <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
            <div className="space-y-4">
              <Field label="Dirección de la oficina física">
                <TextInput
                  value={officeAddress}
                  onChange={(e) => setOfficeAddress(e.target.value)}
                  placeholder="Zona Industrial, Av. Principal, Galpón 4"
                />
              </Field>
              <p className="text-xs text-muted-foreground">
                {officePoint
                  ? `Coordenadas: ${officePoint.lat.toFixed(5)}, ${officePoint.lng.toFixed(5)}`
                  : "Selecciona el punto en el mapa si deseas mostrar tu oficina."}
              </p>
              <div className="flex flex-wrap gap-2">
                <PrimaryButton
                  type="button"
                  disabled={officeBusy || !officePoint}
                  onClick={async () => {
                    if (!officePoint) return;
                    setOfficeBusy(true);
                    try {
                      await saveOffice({
                        data: {
                          officeAddress: officeAddress.trim() || null,
                          lat: officePoint.lat,
                          lng: officePoint.lng,
                        },
                      });
                      await queryClient.invalidateQueries({ queryKey: ["tracking-directory"] });
                      toast.success("Oficina física guardada");
                    } catch (err) {
                      toast.error(message(err));
                    } finally {
                      setOfficeBusy(false);
                    }
                  }}
                >
                  {officeBusy ? "Guardando…" : "Guardar oficina física"}
                </PrimaryButton>
                {officePoint && (
                  <GhostButton
                    type="button"
                    disabled={officeBusy}
                    onClick={async () => {
                      setOfficeBusy(true);
                      try {
                        await saveOffice({
                          data: { officeAddress: null, lat: null, lng: null },
                        });
                        setOfficeAddress("");
                        setOfficePoint(null);
                        await queryClient.invalidateQueries({ queryKey: ["tracking-directory"] });
                        toast.success("Oficina física eliminada");
                      } catch (err) {
                        toast.error(message(err));
                      } finally {
                        setOfficeBusy(false);
                      }
                    }}
                  >
                    Quitar oficina
                  </GhostButton>
                )}
              </div>
            </div>
            <MapPicker
              center={officePoint ?? { lat: 10.16, lng: -68.0 }}
              value={officePoint}
              onPick={setOfficePoint}
            />
          </div>
        </Card>
      )}
    </>
  );
}
