import { IdentityPhotos, VehicleFields } from "@/components/app/Photos";
import { BaseLocation } from "@/components/app/BaseLocation";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { AuthShell } from "@/components/app/AuthShell";
import {
  AccentButton,
  Field,
  GhostButton,
  PrimaryButton,
  SelectInput,
  TextInput,
} from "@/components/app/Field";
import { BODY_TYPES, LICENSES } from "@/lib/mock";
import {
  issueIdentityIntent,
  lookupIdentity,
  registerFreelanceCarrier,
} from "@/lib/backend.functions";

export const Route = createFileRoute("/registro/freelancer")({
  head: () => ({ meta: [{ title: "Registro freelancer — Sin Retorno Vacío" }] }),
  component: Freelancer,
});

function Freelancer() {
  const issueIntent = useServerFn(issueIdentityIntent);
  const lookup = useServerFn(lookupIdentity);
  const register = useServerFn(registerFreelanceCarrier);
  const [step, setStep] = useState(1);
  const [cedula, setCedula] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [licenseGrade, setLicenseGrade] = useState<string>(LICENSES[0]);
  const [vehicle, setVehicle] = useState(false);
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [bodyType, setBodyType] = useState<string>(BODY_TYPES[0]);
  const [maxWeightKg, setMaxWeightKg] = useState("");
  const [maxVolumeM3, setMaxVolumeM3] = useState("");
  const [requiredLicenseGrade, setRequiredLicenseGrade] = useState<string>(LICENSES[0]);
  const [isTractor, setIsTractor] = useState(false);
  const [lookupId, setLookupId] = useState<string>();
  const [manualAllowed, setManualAllowed] = useState(false);
  const [error, setError] = useState("");
  const [registeredRif, setRegisteredRif] = useState("");
  const valid = /^[VE][0-9]{6,9}$/.test(cedula);

  const verify = async () => {
    setError("");
    setManualAllowed(false);
    setLookupId(undefined);
    setVerifying(true);
    try {
      const intent = await issueIntent();
      const result = await lookup({ data: { cedula, nonce: intent.nonce } });
      setName(result.identity.fullName ?? "");
      setLookupId(result.lookupId);
      setStep(2);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo verificar la identidad.");
      setName("");
      setLookupId(undefined);
      setManualAllowed(true);
    } finally {
      setVerifying(false);
    }
  };

  const submitRegistration = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const result = await register({
        data: {
          cedula,
          email,
          password,
          ...(phone ? { phone } : {}),
          ...(name ? { legalName: name } : {}),
          ...(lookupId ? { lookupId } : {}),
          licenseGrade: licenseGrade as (typeof LICENSES)[number],
          ...(vehicle
            ? {
                vehicle: {
                  plate: vehiclePlate.toUpperCase(),
                  bodyType: bodyType as (typeof BODY_TYPES)[number],
                  maxWeightKg,
                  maxVolumeM3,
                  requiredLicenseGrade: requiredLicenseGrade as (typeof LICENSES)[number],
                  isTractor,
                },
              }
            : {}),
        },
      });
      setRegisteredRif(result.companyRif);
      setStep(3);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo completar el registro.");
    } finally {
      setSubmitting(false);
    }
  };

  if (step === 3)
    return (
      <AuthShell
        title="Registro completado"
        subtitle="Tu cuenta y perfil de transporte fueron creados."
      >
        <div className="rounded-2xl border bg-card p-6">
          <div className="grid size-10 place-items-center rounded-full bg-accent">
            <Check className="size-5" />
          </div>
          <p className="mt-4 text-sm">
            RIF de transportista: <span className="font-mono font-semibold">{registeredRif}</span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            La verificación KYC queda pendiente. Ya puedes iniciar sesión y subir el RIF y la póliza
            desde <span className="font-mono">Mi empresa</span> para su revisión.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
          >
            Volver al inicio
          </Link>
        </div>
      </AuthShell>
    );

  return (
    <AuthShell
      title="Regístrate como freelancer"
      subtitle="Verificamos tu identidad y luego completas tus datos."
    >
      <Steps step={step} />
      {step === 1 && (
        <div className="flex flex-col gap-4">
          <Field label="Cédula" hint="Formato: V o E seguido de 6 a 9 dígitos">
            <TextInput
              value={cedula}
              onChange={(e) => {
                setCedula(e.target.value.toUpperCase().replace(/[^VE0-9]/g, ""));
                setLookupId(undefined);
                setName("");
                setManualAllowed(false);
                setError("");
              }}
              placeholder="V12345678"
            />
          </Field>
          <AccentButton disabled={!valid || verifying} onClick={verify}>
            {verifying ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Verificando identidad…
              </>
            ) : (
              "Verificar cédula"
            )}
          </AccentButton>
          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}
          {manualAllowed && (
            <AccentButton
              onClick={() => {
                setLookupId(undefined);
                setStep(2);
              }}
            >
              Continuar con verificación manual
            </AccentButton>
          )}
          <p className="text-center text-sm text-muted-foreground">
            ¿Eres una empresa?{" "}
            <Link to="/registro/empresa" className="font-medium text-foreground underline">
              Registrar empresa
            </Link>
          </p>
        </div>
      )}
      {step === 2 && (
        <form className="flex flex-col gap-4" onSubmit={submitRegistration}>
          <div className="rounded-xl bg-accent/30 px-4 py-3 text-sm">
            <span className="font-medium">
              {lookupId ? "Identidad verificada" : "Registro manual"}
            </span>{" "}
            · {cedula}
          </div>
          <Field label="Nombre legal">
            <TextInput
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              required
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email">
              <TextInput
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </Field>
            <Field label="Teléfono">
              <TextInput
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Opcional"
              />
            </Field>
          </div>
          <Field label="Contraseña">
            <TextInput
              type="password"
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              placeholder="Mínimo 10 caracteres"
            />
          </Field>
          <Field label="Grado de licencia">
            <SelectInput
              value={licenseGrade}
              onChange={(e) => setLicenseGrade(e.target.value)}
              options={LICENSES}
            />
          </Field>
          <label className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
            <input
              type="checkbox"
              checked={vehicle}
              onChange={(e) => setVehicle(e.target.checked)}
              className="size-4 accent-primary"
            />
            Agregar mi vehículo ahora
          </label>
          {vehicle && (
            <div className="grid gap-4 rounded-xl border bg-muted/50 p-4 sm:grid-cols-2">
              <Field label="Placa">
                <TextInput
                  value={vehiclePlate}
                  onChange={(e) =>
                    setVehiclePlate(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
                  }
                  maxLength={10}
                  required
                />
              </Field>
              <Field label="Carrocería">
                <SelectInput
                  value={bodyType}
                  onChange={(e) => setBodyType(e.target.value)}
                  options={BODY_TYPES}
                />
              </Field>
              <Field label="Peso máximo (kg)">
                <TextInput
                  type="number"
                  min={0}
                  step="0.01"
                  value={maxWeightKg}
                  onChange={(e) => setMaxWeightKg(e.target.value)}
                  required
                />
              </Field>
              <Field label="Volumen máximo (m³)">
                <TextInput
                  type="number"
                  min={0}
                  step="0.01"
                  value={maxVolumeM3}
                  onChange={(e) => setMaxVolumeM3(e.target.value)}
                  required
                />
              </Field>
              <Field label="Licencia requerida">
                <SelectInput
                  value={requiredLicenseGrade}
                  onChange={(e) => setRequiredLicenseGrade(e.target.value)}
                  options={LICENSES}
                />
              </Field>
              <label className="flex items-center gap-2 self-end text-sm">
                <input
                  type="checkbox"
                  checked={isTractor}
                  onChange={(e) => setIsTractor(e.target.checked)}
                />
                Es tractora
              </label>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Este endpoint no recibe fotos, ubicación ni documentos KYC. La carga documental requiere
            una API adicional.
          </p>
          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <GhostButton type="button" onClick={() => setStep(1)}>
              Volver
            </GhostButton>
            <PrimaryButton type="submit" className="flex-1" disabled={submitting}>
              {submitting ? "Registrando…" : "Registrar freelancer"}
            </PrimaryButton>
          </div>
        </form>
      )}
    </AuthShell>
  );
}

function Steps({ step }: { step: number }) {
  return (
    <div className="mb-6 flex gap-2">
      {["Identidad", "Datos"].map((s, i) => (
        <div key={s} className="flex-1">
          <div className={`h-1 rounded-full ${step > i ? "bg-primary" : "bg-border"}`} />
          <p className="mt-2 text-xs text-muted-foreground">
            {i + 1}. {s}
          </p>
        </div>
      ))}
    </div>
  );
}
