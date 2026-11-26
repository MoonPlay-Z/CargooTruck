import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { AuthShell } from "@/components/app/AuthShell";
import { Field, GhostButton, PrimaryButton, TextInput } from "@/components/app/Field";
import {
  registerShipper,
  registerTransportCompany,
  verifyCompanyRif,
} from "@/lib/backend.functions";

type Tipo = "emisora" | "transportista";

export const Route = createFileRoute("/registro/empresa")({
  validateSearch: (s: Record<string, unknown>): { tipo?: Tipo } =>
    s["tipo"] === "emisora" || s["tipo"] === "transportista" ? { tipo: s["tipo"] } : {},
  head: () => ({ meta: [{ title: "Registro de empresa — Sin Retorno Vacío" }] }),
  component: Empresa,
});

const TIPOS: { id: Tipo; t: string; d: string }[] = [
  { id: "emisora", t: "Empresa emisora", d: "Necesito enviar mercancía" },
  { id: "transportista", t: "Empresa transportista", d: "Tengo flota y hago envíos" },
];

function Empresa() {
  const nav = useNavigate({ from: "/registro/empresa" });
  const register = useServerFn(registerTransportCompany);
  const registerShipperAccount = useServerFn(registerShipper);
  const verifyRifRequest = useServerFn(verifyCompanyRif);
  const { tipo = "emisora" } = Route.useSearch();
  const emisora = tipo === "emisora";
  const [rif, setRif] = useState("");
  const [legalName, setLegalName] = useState("");
  const [ownerCedula, setOwnerCedula] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [verifyingRif, setVerifyingRif] = useState(false);
  const [verifiedRif, setVerifiedRif] = useState("");
  const [rifVerificationMessage, setRifVerificationMessage] = useState("");
  const [rifVerificationValid, setRifVerificationValid] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [registeredRif, setRegisteredRif] = useState("");
  const [registeredKind, setRegisteredKind] = useState<Tipo>("transportista");

  const updateRif = (value: string) => {
    setRif(value.toUpperCase().replace(/[^VEJGPC0-9]/g, ""));
    setVerifiedRif("");
    setRifVerificationMessage("");
    setRifVerificationValid(null);
    setError("");
  };

  const verifyRif = async () => {
    const candidate = rif.toUpperCase().replace(/[^VEJGPC0-9]/g, "");
    setVerifiedRif("");
    setRifVerificationMessage("");
    setRifVerificationValid(null);
    if (!/^[VEJGPC][0-9]{9}$/.test(candidate)) {
      setRifVerificationValid(false);
      setRifVerificationMessage("Ingresa un RIF con una letra y nueve dígitos.");
      return;
    }

    setVerifyingRif(true);
    try {
      const result = await verifyRifRequest({ data: { rif: candidate } });
      setRif(result.rif);
      setVerifiedRif(result.rif);
      setRifVerificationValid(true);
      setRifVerificationMessage(
        "Formato y dígito verificador correctos; no consulta SENIAT. Completa la razón social y los demás datos manualmente según el documento oficial.",
      );
    } catch (reason) {
      setRifVerificationValid(false);
      setRifVerificationMessage(
        reason instanceof Error ? reason.message : "No se pudo verificar el RIF.",
      );
    } finally {
      setVerifyingRif(false);
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const normalizedRif = rif.toUpperCase().replace(/[^VEJGPC0-9]/g, "");
    if (verifiedRif !== normalizedRif) {
      setError("Verifica el formato y dígito del RIF antes de registrar la empresa.");
      return;
    }
    setSubmitting(true);
    try {
      if (emisora) {
        const result = await registerShipperAccount({
          data: {
            rif: rif.toUpperCase().replace(/[^VEJGPC0-9]/g, ""),
            legalName,
            ownerCedula: ownerCedula.toUpperCase().replace(/[^VE0-9]/g, ""),
            email: ownerEmail,
            password: ownerPassword,
            ...(ownerPhone ? { phone: ownerPhone } : {}),
          },
        });
        setRegisteredRif(result.shipperRif);
        setRegisteredKind("emisora");
      } else {
        const result = await register({
          data: {
            rif: rif.toUpperCase().replace(/[^VEJGPC0-9]/g, ""),
            legalName,
            ownerCedula: ownerCedula.toUpperCase().replace(/[^VE0-9]/g, ""),
            ownerEmail,
            ownerPassword,
            ...(ownerPhone ? { ownerPhone } : {}),
          },
        });
        setRegisteredRif(result.companyRif);
        setRegisteredKind("transportista");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo registrar la empresa.");
    } finally {
      setSubmitting(false);
    }
  };

  const rifField = (
    <div className="space-y-2">
      <Field label="RIF de la empresa" hint="Una letra y nueve dígitos, sin guiones">
        <TextInput
          value={rif}
          onChange={(event) => updateRif(event.target.value)}
          required
          pattern="[VEJGPC][0-9]{9}"
          maxLength={10}
          className="uppercase"
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <PrimaryButton type="button" onClick={verifyRif} disabled={verifyingRif || submitting}>
          {verifyingRif
            ? "Verificando…"
            : verifiedRif !== "" && verifiedRif === rif
              ? "RIF verificado"
              : "Verificar RIF"}
        </PrimaryButton>
        {rifVerificationMessage && (
          <p
            role={rifVerificationValid ? "status" : "alert"}
            className={`text-xs ${
              rifVerificationValid ? "text-muted-foreground" : "text-destructive"
            }`}
          >
            {rifVerificationMessage}
          </p>
        )}
      </div>
    </div>
  );

  if (registeredRif) {
    return (
      <AuthShell
        title="Registro completado"
        subtitle={
          registeredKind === "emisora"
            ? "La empresa emisora fue creada."
            : "La empresa transportista fue creada."
        }
      >
        <div className="rounded-2xl border bg-card p-6">
          <div className="grid size-10 place-items-center rounded-full bg-accent">
            <Check className="size-5" />
          </div>
          <p className="mt-4 text-sm">
            RIF de empresa: <span className="font-mono font-semibold">{registeredRif}</span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            La empresa queda pendiente de verificación KYC. Ya puedes iniciar sesión y subir los
            documentos obligatorios desde <span className="font-mono">Mi empresa</span>;
            {registeredKind === "emisora"
              ? " las cargas se habilitan después de aprobar el perfil."
              : " un administrador debe aprobarlos antes de poder operar."}
          </p>
          <Link
            to="/login"
            className="mt-6 inline-flex rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
          >
            Iniciar sesión
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={emisora ? "Registra tu empresa emisora" : "Registra tu transportista"}
      subtitle={
        emisora
          ? "Registra una cuenta para publicar solicitudes de transporte."
          : "Registra el RIF de la empresa y a su propietario."
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-2">
        {TIPOS.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => nav({ to: ".", search: { tipo: o.id }, replace: true })}
            className={`rounded-xl border p-3 text-left transition ${tipo === o.id ? "border-primary bg-accent/40" : "hover:bg-muted"}`}
          >
            <span className="block text-sm font-semibold">{o.t}</span>
            <span className="block text-xs text-muted-foreground">{o.d}</span>
          </button>
        ))}
      </div>
      {emisora ? (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            {rifField}
            <Field
              label="Razón social"
              hint="Completa este dato manualmente según el documento oficial del RIF."
            >
              <TextInput
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                required
                minLength={2}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Cédula del representante">
              <TextInput
                value={ownerCedula}
                onChange={(e) =>
                  setOwnerCedula(e.target.value.toUpperCase().replace(/[^VE0-9]/g, ""))
                }
                required
                pattern="[VE][0-9]{6,9}"
              />
            </Field>
            <Field label="Email del representante">
              <TextInput
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                required
              />
            </Field>
          </div>
          <Field label="Teléfono del representante">
            <TextInput
              type="tel"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              placeholder="Opcional"
            />
          </Field>
          <Field label="Contraseña">
            <TextInput
              type="password"
              value={ownerPassword}
              onChange={(e) => setOwnerPassword(e.target.value)}
              minLength={10}
              required
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            El perfil queda pendiente de verificación; no se puede publicar una carga antes del KYC.
          </p>
          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Link to="/">
              <GhostButton type="button">Cancelar</GhostButton>
            </Link>
            <PrimaryButton type="submit" className="flex-1" disabled={submitting}>
              {submitting ? "Registrando…" : "Registrar empresa emisora"}
            </PrimaryButton>
          </div>
        </form>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            {rifField}
            <Field
              label="Razón social"
              hint="Completa este dato manualmente según el documento oficial del RIF."
            >
              <TextInput
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                required
                minLength={2}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Cédula del propietario">
              <TextInput
                value={ownerCedula}
                onChange={(e) =>
                  setOwnerCedula(e.target.value.toUpperCase().replace(/[^VE0-9]/g, ""))
                }
                required
                pattern="[VE][0-9]{6,9}"
              />
            </Field>
            <Field label="Email del propietario">
              <TextInput
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                required
              />
            </Field>
          </div>
          <Field label="Teléfono del propietario">
            <TextInput
              type="tel"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              placeholder="Opcional"
            />
          </Field>
          <Field label="Contraseña">
            <TextInput
              type="password"
              value={ownerPassword}
              onChange={(e) => setOwnerPassword(e.target.value)}
              minLength={10}
              required
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            La API de registro no recibe archivos ni ubicación. La empresa queda pendiente de KYC.
          </p>
          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Link to="/">
              <GhostButton type="button">Cancelar</GhostButton>
            </Link>
            <PrimaryButton type="submit" className="flex-1" disabled={submitting}>
              {submitting ? "Registrando…" : "Registrar empresa"}
            </PrimaryButton>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
