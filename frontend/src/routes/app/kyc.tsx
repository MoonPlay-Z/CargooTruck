import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { GhostButton, PrimaryButton } from "@/components/app/Field";
import { kycQueue } from "@/lib/mock";

export const Route = createFileRoute("/app/kyc")({ component: Kyc });

const TYPE: Record<string, string> = {
  CARRIER_COMPANY: "Empresa",
  MEMBER: "Miembro",
  VEHICLE: "Vehículo",
  TRAILER: "Remolque",
};

function Kyc() {
  const [decided, setDecided] = useState<Record<string, string>>({});
  return (
    <>
      <PageHeader eyebrow="Admin" title="Aprobación KYC" />
      <p className="-mt-4 mb-6 max-w-2xl text-sm text-muted-foreground">
        Solo se aprueba con todos los documentos obligatorios aprobados y vigentes. Verificación
        externa no equivale a KYC aprobado.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {kycQueue.map((k) => {
          const allOk = Object.values(k.docs).every((d) => d === "APPROVED");
          const d = decided[k.id];
          return (
            <div key={k.id} className="rounded-2xl border bg-card p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    {TYPE[k.type]} · <span className="font-mono">{k.id}</span>
                  </p>
                  <p className="truncate font-display text-lg font-semibold">{k.name}</p>
                </div>
                <StatusBadge status={d ?? "PENDING_VERIFICATION"} />
              </div>
              <ul className="mt-4 space-y-2">
                {Object.entries(k.docs).map(([doc, st]) => (
                  <li
                    key={doc}
                    className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm"
                  >
                    <span className="font-mono text-xs">{doc}</span>
                    <StatusBadge status={st} />
                  </li>
                ))}
              </ul>
              {!d && (
                <div className="mt-4 flex gap-2">
                  <GhostButton
                    className="flex-1"
                    onClick={() => setDecided({ ...decided, [k.id]: "REJECTED" })}
                  >
                    Rechazar
                  </GhostButton>
                  <PrimaryButton
                    className="flex-1"
                    disabled={!allOk}
                    title={allOk ? "" : "Faltan documentos aprobados"}
                    onClick={() => setDecided({ ...decided, [k.id]: "VERIFIED" })}
                  >
                    Aprobar
                  </PrimaryButton>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
