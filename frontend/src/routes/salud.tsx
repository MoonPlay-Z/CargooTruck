import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, ArrowLeft, RefreshCw } from "lucide-react";
import { GhostButton } from "@/components/app/Field";
import { getBackendHealth } from "@/lib/backend.functions";

export const Route = createFileRoute("/salud")({
  head: () => ({ meta: [{ title: "Salud del sistema — Sin Retorno Vacío" }] }),
  component: Salud,
});

function Salud() {
  const checkHealth = useServerFn(getBackendHealth);
  const [apiState, setApiState] = useState<"Verificando" | "Conectada" | "No disponible">(
    "Verificando",
  );
  const [apiError, setApiError] = useState("");

  const refresh = useCallback(async () => {
    setApiState("Verificando");
    setApiError("");
    try {
      await checkHealth();
      setApiState("Conectada");
    } catch (reason) {
      setApiState("No disponible");
      setApiError(reason instanceof Error ? reason.message : "No se pudo consultar /health.");
    }
  }, [checkHealth]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const services = [
    {
      name: "API REST",
      state: apiState,
      ok: apiState === "Conectada",
      hint: "Consulta real a GET /health",
    },
    {
      name: "Tiempo real (Socket.IO)",
      state: "No verificado",
      ok: false,
      hint: "El backend no expone un endpoint de salud para Socket.IO.",
    },
    {
      name: "Verificación de identidad",
      state: "No verificada",
      ok: false,
      hint: "La disponibilidad del proveedor no forma parte de GET /health.",
    },
    {
      name: "Aplicación web",
      state: "Operativa",
      ok: true,
      hint: "Esta página carga correctamente",
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-3xl px-6 py-10">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Inicio
        </Link>
        <div className="mt-6 flex items-center justify-between gap-4">
          <h1 className="font-display text-4xl font-semibold tracking-tight">Salud del sistema</h1>
          <GhostButton
            type="button"
            onClick={() => void refresh()}
            disabled={apiState === "Verificando"}
          >
            <RefreshCw className="size-4" />
            Actualizar
          </GhostButton>
        </div>
        {apiError && (
          <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {apiError}
          </p>
        )}
        <ul className="mt-8 divide-y rounded-2xl border bg-card">
          {services.map((s) => (
            <li key={s.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-5">
              <div className="min-w-0">
                <p className="font-medium">{s.name}</p>
                <p className="text-xs text-muted-foreground">{s.hint}</p>
              </div>
              <span className="inline-flex items-center gap-2 text-sm">
                <span
                  className={`size-2.5 rounded-full ${s.ok ? "bg-success" : "bg-destructive"}`}
                />
                {s.state}
              </span>
            </li>
          ))}
        </ul>
        <Link to="/sistema" className="mt-6 inline-block text-sm font-medium underline">
          Ver mapa de compatibilidad por rol
        </Link>
      </div>
    </div>
  );
}
