import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, Plug } from "lucide-react";
import { INTEGRATION_LABEL, SYSTEM, coverageSummary, type Module } from "@/lib/system-map";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sistema")({
  head: () => ({
    meta: [
      { title: "Mapa del sistema — Sin Retorno Vacío" },
      { name: "description", content: "Funciones, módulos e integraciones por rol." },
    ],
  }),
  component: Sistema,
});

const COV = {
  COMPLETO: "bg-accent text-accent-foreground",
  PARCIAL: "bg-amber-100 text-amber-900",
  PENDIENTE: "bg-muted text-muted-foreground",
} as const;
const COV_LABEL = {
  COMPLETO: "Pantalla completa",
  PARCIAL: "Parcial",
  PENDIENTE: "Pendiente",
} as const;

function Sistema() {
  const [tab, setTab] = useState(SYSTEM[0]!.id);
  const section = SYSTEM.find((s) => s.id === tab)!;
  const total = coverageSummary();
  const local = coverageSummary([section]);
  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Inicio
        </Link>
        <p className="mt-6 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Salud y compatibilidad
        </p>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight">
          Mapa del sistema
        </h1>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Box
            label="Cobertura de pantallas"
            value={`${total.pct}%`}
            hint={`${total.done} de ${total.total} módulos completos`}
          />
          <Box label="API REST" value="Conectada" hint="Datos reales de /operations/snapshot" />
          <Box
            label="Tiempo real (Socket.IO)"
            value="Pendiente"
            hint="La telemetría se consulta por sondeo del read-model"
          />
        </div>

        <div className="mt-10 flex flex-wrap gap-2">
          {SYSTEM.map((s) => (
            <button
              key={s.id}
              onClick={() => setTab(s.id)}
              className={cn(
                "rounded-xl border px-4 py-2 text-sm font-medium transition",
                tab === s.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:border-ring",
              )}
            >
              {s.title}
            </button>
          ))}
        </div>

        <section className="mt-6 rounded-2xl border bg-card p-6">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-semibold">{section.title}</h2>
              <p className="text-muted-foreground">{section.who}</p>
            </div>
            <p className="font-mono text-sm">
              {local.done}/{local.total} completos · {local.pct}%
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {section.integrations.map((i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs"
              >
                <Plug className="size-3" />
                {i}
              </span>
            ))}
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {section.modules.map((m) => (
              <ModuleCard key={m.name} m={m} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function ModuleCard({ m }: { m: Module }) {
  return (
    <div className="flex flex-col rounded-xl border p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <h3 className="min-w-0 font-display font-semibold">{m.name}</h3>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
            COV[m.coverage],
          )}
        >
          {COV_LABEL[m.coverage]}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{INTEGRATION_LABEL[m.integration]}</p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
        {m.functions.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      {m.endpoints.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {m.endpoints.map((e) => (
            <code key={e} className="rounded-md bg-muted px-2 py-0.5 font-mono text-[11px]">
              {e}
            </code>
          ))}
        </div>
      )}
      {m.note && <p className="mt-3 text-xs text-muted-foreground">⚠ {m.note}</p>}
      {m.route && (
        <Link to={m.route} className="mt-auto pt-4 text-sm font-medium underline">
          Abrir pantalla
        </Link>
      )}
    </div>
  );
}

function Box({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border bg-card p-5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
