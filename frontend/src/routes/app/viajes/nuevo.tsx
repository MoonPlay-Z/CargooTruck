import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Check } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import {
  Card,
  Field,
  GhostButton,
  PrimaryButton,
  SelectInput,
  TextInput,
} from "@/components/app/Field";
import { useLegacyOperations } from "@/lib/live-data";

export const Route = createFileRoute("/app/viajes/nuevo")({ component: NuevoViaje });

function NuevoViaje() {
  const { members, shipments, vehicles, trailers } = useLegacyOperations();
  const nav = useNavigate();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const open = shipments.filter((s) => s.status !== "COMPLETED");
  const drivers = members.filter((m) => m.role === "COMPANY_DRIVER" && m.kyc === "VERIFIED");
  const units = vehicles.filter((v) => v.kyc === "VERIFIED" && v.status !== "MAINTENANCE");
  return (
    <>
      <PageHeader eyebrow="Viajes" title="Crear viaje y asignar unidad" />
      <div className="mb-6 flex gap-2">
        {["Viaje", "Asignación", "Listo"].map((s, i) => (
          <div key={s} className="flex-1">
            <div className={`h-1 rounded-full ${step > i ? "bg-primary" : "bg-border"}`} />
            <p className="mt-2 text-xs text-muted-foreground">
              {i + 1}. {s}
            </p>
          </div>
        ))}
      </div>
      <Card className="max-w-2xl">
        {step === 1 && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setStep(2);
            }}
          >
            <Field label="Carga reservada">
              <SelectInput options={open.map((s) => `${s.id} · ${s.route}`)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Salida programada">
                <TextInput type="datetime-local" required />
              </Field>
              <Field label="ETA estimada">
                <TextInput type="datetime-local" required />
              </Field>
            </div>
            <Field label="Corredor" hint="Ruta de ida; el retorno se empareja automáticamente">
              <TextInput placeholder="Autopista Centro Occidental" />
            </Field>
            <PrimaryButton type="submit">Continuar</PrimaryButton>
          </form>
        )}
        {step === 2 && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setStep(3);
            }}
          >
            <Field label="Chofer" hint="Solo choferes verificados y sin descanso obligatorio">
              <SelectInput options={drivers.map((d) => d.name)} />
            </Field>
            <Field label="Vehículo">
              <SelectInput options={units.map((v) => `${v.plate} · ${v.body}`)} />
            </Field>
            <Field label="Remolque">
              <SelectInput options={["Sin remolque", ...trailers.map((t) => t.plate)]} />
            </Field>
            <div className="flex gap-2">
              <GhostButton type="button" onClick={() => setStep(1)}>
                Volver
              </GhostButton>
              <PrimaryButton type="submit" className="flex-1">
                Asignar unidad
              </PrimaryButton>
            </div>
          </form>
        )}
        {step === 3 && (
          <div>
            <div className="grid size-10 place-items-center rounded-full bg-accent">
              <Check className="size-5" />
            </div>
            <h2 className="mt-4 font-display text-xl font-semibold">Viaje creado y asignado</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              El chofer recibirá el viaje en su panel. Puedes reasignar mientras no haya iniciado.
            </p>
            <div className="mt-6 flex gap-2">
              <GhostButton onClick={() => setStep(2)}>Reasignar</GhostButton>
              <PrimaryButton onClick={() => nav({ to: "/app/viajes" })}>Ir a viajes</PrimaryButton>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
