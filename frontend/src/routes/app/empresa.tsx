import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Upload } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Card, Field, PrimaryButton, TextInput } from "@/components/app/Field";

export const Route = createFileRoute("/app/empresa")({ component: Empresa });

const DOCS = [
  { key: "RIF", label: "RIF de la empresa", status: "APPROVED" },
  { key: "CARGO_POLICY", label: "Póliza de carga", status: "PENDING_REVIEW" },
];

function Empresa() {
  const [sent, setSent] = useState<string | null>(null);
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
            <StatusBadge status="PENDING_VERIFICATION" />
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="RIF">
              <TextInput defaultValue="J401234567" disabled />
            </Field>
            <Field label="Razón social">
              <TextInput defaultValue="Transportes Llanos C.A." disabled />
            </Field>
            <Field label="Propietario">
              <TextInput defaultValue="V12345678" disabled />
            </Field>
            <Field label="Email">
              <TextInput defaultValue="owner@llanos.com.ve" disabled />
            </Field>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Los cambios de RIF o propietario requieren una nueva verificación.
          </p>
        </Card>
        <Card>
          <h2 className="font-display text-lg font-semibold">Documentos KYC</h2>
          <ul className="mt-4 divide-y">
            {DOCS.map((d) => (
              <li
                key={d.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{d.label}</p>
                  <StatusBadge
                    status={sent === d.key ? "PENDING_REVIEW" : d.status}
                    className="mt-1"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium hover:bg-muted">
                  <Upload className="size-3.5" />
                  Subir
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    className="sr-only"
                    onChange={() => setSent(d.key)}
                  />
                </label>
              </li>
            ))}
          </ul>
          {sent && (
            <p className="mt-3 text-xs text-muted-foreground">Documento enviado a revisión.</p>
          )}
          <PrimaryButton className="mt-4 w-full" disabled>
            Solicitar verificación
          </PrimaryButton>
        </Card>
      </div>
    </>
  );
}
