import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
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
import { BODY_TYPES, kg } from "@/lib/mock";
import { useLegacyOperations } from "@/lib/live-data";

export const Route = createFileRoute("/app/remolques")({ component: Remolques });

function Remolques() {
  const { trailers, vehicles, snapshot } = useLegacyOperations();
  const [list, setList] = useState(trailers);
  const [open, setOpen] = useState(false);
  const seeded = useRef(false);
  useEffect(() => {
    if (!snapshot || seeded.current) return;
    seeded.current = true;
    setList(trailers);
  }, [snapshot, trailers]);
  return (
    <>
      <PageHeader
        eyebrow="Flota"
        title="Remolques"
        actions={
          <PrimaryButton onClick={() => setOpen(true)}>
            <Plus className="size-4" />
            Agregar remolque
          </PrimaryButton>
        }
      />
      {open && (
        <Card className="mb-6">
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setList([
                {
                  plate: String(f.get("plate")).toUpperCase(),
                  body: String(f.get("body")),
                  weight: Number(f.get("weight")),
                  volume: Number(f.get("volume")),
                  linkedTo: String(f.get("linked")),
                  kyc: "PENDING_VERIFICATION",
                },
                ...list,
              ]);
              setOpen(false);
            }}
          >
            <Field label="Placa">
              <TextInput name="plate" required className="uppercase" />
            </Field>
            <Field label="Carrocería">
              <SelectInput name="body" options={BODY_TYPES} />
            </Field>
            <Field label="Peso máximo (kg)">
              <TextInput name="weight" type="number" min={1} step="0.01" required />
            </Field>
            <Field label="Volumen máximo (m³)">
              <TextInput name="volume" type="number" min={0} step="0.01" required />
            </Field>
            <Field label="Enganchar a vehículo">
              <SelectInput name="linked" options={["—", ...vehicles.map((v) => v.plate)]} />
            </Field>
            <div className="flex items-end gap-2">
              <GhostButton type="button" onClick={() => setOpen(false)}>
                Cancelar
              </GhostButton>
              <PrimaryButton type="submit" className="flex-1">
                Guardar
              </PrimaryButton>
            </div>
          </form>
        </Card>
      )}
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              {["Placa", "Carrocería", "Capacidad", "Vehículo", "KYC"].map((h) => (
                <th key={h} className="px-5 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.map((t) => (
              <tr key={t.plate}>
                <td className="px-5 py-3 font-mono">{t.plate}</td>
                <td className="px-5 py-3">{t.body}</td>
                <td className="px-5 py-3">
                  {kg(t.weight)} · {t.volume} m³
                </td>
                <td className="px-5 py-3 font-mono">{t.linkedTo}</td>
                <td className="px-5 py-3">
                  <StatusBadge status={t.kyc} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
