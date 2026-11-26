import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AuthShell } from "@/components/app/AuthShell";
import { Field, PrimaryButton, TextInput } from "@/components/app/Field";
import { loginToBackend } from "@/lib/backend.functions";

export const Route = createFileRoute("/login")({
  // Sólo rutas internas: evita convertir `?next=` en un redireccionamiento abierto.
  validateSearch: (search: Record<string, unknown>): { next?: string } => {
    const raw = search["next"];
    return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//")
      ? { next: raw }
      : {};
  },
  head: () => ({ meta: [{ title: "Iniciar sesión — Sin Retorno Vacío" }] }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const { next } = Route.useSearch();
  const login = useServerFn(loginToBackend);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [companyRif, setCompanyRif] = useState("");
  const [companyRifs, setCompanyRifs] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <AuthShell title="Bienvenido de vuelta" subtitle="Ingresa para gestionar tus cargas y viajes.">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          try {
            const result = await login({
              data: {
                identifier,
                password,
                ...(companyRif ? { companyRif } : {}),
              },
            });
            if (result.requiresCompanySelection) {
              setCompanyRifs(result.companyRifs);
              setError(
                "Esta cuenta pertenece a varias empresas. Selecciona la empresa para continuar.",
              );
              return;
            }
            if (next) {
              window.location.assign(next);
              return;
            }
            await navigate({ to: "/app" });
          } catch (loginError) {
            setError(
              loginError instanceof Error ? loginError.message : "No se pudo iniciar sesión.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Cédula o email">
          <TextInput
            required
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            placeholder="V12345678 o tu@correo.com"
          />
        </Field>
        <Field label="Contraseña">
          <TextInput
            required
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Tu contraseña"
          />
        </Field>
        {companyRifs.length > 0 && (
          <Field label="RIF de la empresa">
            <TextInput
              required
              value={companyRif}
              onChange={(event) => setCompanyRif(event.target.value.toUpperCase())}
              placeholder="J123456789"
            />
            <div className="flex flex-wrap gap-2">
              {companyRifs.map((rif) => (
                <button
                  key={rif}
                  type="button"
                  className="rounded-full border px-3 py-1 text-xs"
                  onClick={() => setCompanyRif(rif)}
                >
                  {rif}
                </button>
              ))}
            </div>
          </Field>
        )}
        <Link
          to="/recuperar"
          className="self-end text-sm text-muted-foreground hover:text-foreground"
        >
          ¿Olvidaste tu contraseña?
        </Link>
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm"
          >
            {error}
          </p>
        )}
        <PrimaryButton type="submit" disabled={busy}>
          {busy ? "Verificando…" : "Iniciar sesión"}
        </PrimaryButton>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        ¿No tienes cuenta?{" "}
        <Link to="/registro/freelancer" className="font-medium text-foreground underline">
          Transportista
        </Link>
        {" · "}
        <Link
          to="/registro/empresa"
          search={{ tipo: "emisora" }}
          className="font-medium text-foreground underline"
        >
          Empresa emisora
        </Link>
      </p>
    </AuthShell>
  );
}
