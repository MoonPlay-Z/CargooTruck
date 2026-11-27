import { IdentityPhotos } from "@/components/app/Photos";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Link2, Plus, Star, Truck, UserPlus, Unlink } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Field, GhostButton, PrimaryButton, SelectInput, TextInput } from "@/components/app/Field";
import { BODY_TYPES, LICENSES, kg } from "@/lib/mock";
import { COMPANY_ROLE_LABEL, LICENSE_LABEL, labelOf } from "@/lib/labels";
import { useLegacyOperations } from "@/lib/live-data";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { addVehicleToFleet, addMemberToFleet } from "@/lib/backend.functions";

export const Route = createFileRoute("/app/flota")({
  head: () => ({
    meta: [
      { title: "Flota y miembros — CargooTruck" },
      { name: "description", content: "Vehículos, miembros, asignaciones y choferes freelancer." },
    ],
  }),
  component: Flota,
});

type Tab = "v" | "m" | "f";
const LICENSE_RANK = ["3ER_GRADO", "4TO_GRADO", "5TO_GRADO", "TITULO_SUPERIOR"];
const canDrive = (driverLic: string, vehicleLic: string) =>
  LICENSE_RANK.indexOf(driverLic) >= LICENSE_RANK.indexOf(vehicleLic);

function Flota() {
  const queryClient = useQueryClient();
  const {
    vehicles: liveVehicles,
    members: liveMembers,
    freelancers: liveFreelancers,
    snapshot,
  } = useLegacyOperations();
  const [tab, setTab] = useState<Tab>("v");
  const [open, setOpen] = useState(false);
  const [vehicles, setVehicles] = useState(liveVehicles);
  const [members, setMembers] = useState(liveMembers);
  const [freelancers, setFreelancers] = useState(liveFreelancers);
  useEffect(() => {
    if (!snapshot) return;
    setVehicles(liveVehicles);
    setMembers(liveMembers);
    setFreelancers(liveFreelancers);
  }, [snapshot, liveVehicles, liveMembers, liveFreelancers]);

  const [vehicleForm, setVehicleForm] = useState<{
    plate: string;
    bodyType: (typeof BODY_TYPES)[number];
    maxWeightKg: string;
    maxVolumeM3: string;
    requiredLicenseGrade: (typeof LICENSES)[number];
  }>({
    plate: "",
    bodyType: BODY_TYPES[0],
    maxWeightKg: "",
    maxVolumeM3: "",
    requiredLicenseGrade: LICENSES[0],
  });
  const [memberForm, setMemberForm] = useState<{
    cedula: string;
    email: string;
    password: string;
    phone: string;
    companyRole: "COMPANY_DRIVER" | "FLEET_DISPATCHER" | "COMPANY_OWNER";
    licenseGrade: (typeof LICENSES)[number];
  }>({
    cedula: "",
    email: "",
    password: "",
    phone: "",
    companyRole: "COMPANY_DRIVER",
    licenseGrade: LICENSES[0],
  });

  const registerVehicleFn = useServerFn(addVehicleToFleet);
  const addMemberFn = useServerFn(addMemberToFleet);

  const vehicleMutation = useMutation({
    mutationFn: () =>
      registerVehicleFn({
        data: {
          plate: vehicleForm.plate.trim().toUpperCase(),
          bodyType: vehicleForm.bodyType,
          maxWeightKg: vehicleForm.maxWeightKg.trim(),
          maxVolumeM3: vehicleForm.maxVolumeM3.trim(),
          requiredLicenseGrade: vehicleForm.requiredLicenseGrade,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Vehículo ${res.plate} registrado en la flota`);
      setVehicleForm({
        plate: "",
        bodyType: BODY_TYPES[0],
        maxWeightKg: "",
        maxVolumeM3: "",
        requiredLicenseGrade: LICENSES[0],
      });
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar el vehículo.");
    },
  });

  const memberMutation = useMutation({
    mutationFn: () =>
      addMemberFn({
        data: {
          cedula: memberForm.cedula.trim().toUpperCase(),
          email: memberForm.email.trim(),
          password: memberForm.password,
          ...(memberForm.phone.trim() ? { phone: memberForm.phone.trim() } : {}),
          companyRole: memberForm.companyRole,
          ...(memberForm.companyRole === "COMPANY_DRIVER"
            ? { licenseGrade: memberForm.licenseGrade }
            : {}),
        },
      }),
    onSuccess: () => {
      toast.success("Miembro registrado en la flota");
      setMemberForm({
        cedula: "",
        email: "",
        password: "",
        phone: "",
        companyRole: "COMPANY_DRIVER",
        licenseGrade: LICENSES[0],
      });
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["operations-snapshot"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar el miembro.");
    },
  });
  const [assignFor, setAssignFor] = useState<string | null>(null); // nombre del miembro
  const [pick, setPick] = useState("");
  const [invite, setInvite] = useState<string | null>(null);

  const vehicleOf = (name: string) => vehicles.find((v) => v.driver === name);
  const member = members.find((m) => m.name === assignFor);
  const eligible = member
    ? vehicles.filter(
        (v) =>
          v.kyc === "VERIFIED" &&
          v.status !== "MAINTENANCE" &&
          v.status !== "IN_TRANSIT" &&
          canDrive(member.license, v.license) &&
          (v.driver === "—" || v.driver === member.name),
      )
    : [];

  const assign = () => {
    if (!member || !pick) return;
    setVehicles((vs) =>
      vs.map((v) =>
        v.driver === member.name
          ? { ...v, driver: "—", status: "AVAILABLE_IDLE" }
          : v.plate === pick
            ? { ...v, driver: member.name, status: "ASSIGNED" }
            : v,
      ),
    );
    setAssignFor(null);
  };
  const unassign = (name: string) =>
    setVehicles((vs) =>
      vs.map((v) =>
        v.driver === name && v.status !== "IN_TRANSIT"
          ? { ...v, driver: "—", status: "AVAILABLE_IDLE" }
          : v,
      ),
    );

  const label =
    tab === "v" ? "Registrar vehículo" : tab === "m" ? "Agregar miembro" : "Invitar freelancer";
  return (
    <>
      <PageHeader
        eyebrow="Mi empresa"
        title="Flota y miembros"
        actions={
          <PrimaryButton onClick={() => setOpen(true)}>
            <Plus className="size-4" />
            {label}
          </PrimaryButton>
        }
      />
      <div className="mb-6 inline-flex rounded-xl border bg-card p-1">
        {(
          [
            ["v", "Vehículos"],
            ["m", "Miembros"],
            ["f", "Freelancers"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn(
              "rounded-lg px-4 py-1.5 text-sm font-medium",
              tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground",
            )}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === "v" && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles.map((v) => (
            <div key={v.plate} className="rounded-2xl border bg-card p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-lg font-medium">{v.plate}</p>
                  <p className="text-sm text-muted-foreground">{v.body}</p>
                </div>
                <StatusBadge status={v.status} />
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Peso máx.</dt>
                  <dd>{kg(v.weight)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Volumen</dt>
                  <dd>{v.volume} m³</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Chofer</dt>
                  <dd className="truncate">{v.driver}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">KYC</dt>
                  <dd>
                    <StatusBadge status={v.kyc} />
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      )}

      {tab === "m" && (
        <div className="divide-y rounded-2xl border bg-card">
          {members.map((m) => {
            const v = vehicleOf(m.name);
            const isDriver = m.role === "COMPANY_DRIVER";
            return (
              <div
                key={m.name}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-4 lg:grid-cols-[auto_1fr_1fr_auto_auto]"
              >
                <div className="grid size-10 place-items-center rounded-full bg-muted font-display font-semibold">
                  {m.name[0]}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Cédula {m.cedula} · {labelOf(COMPANY_ROLE_LABEL, m.role)} · Licencia{" "}
                    {labelOf(LICENSE_LABEL, m.license)}
                  </p>
                </div>
                <div className="col-span-3 flex items-center gap-2 text-sm lg:col-span-1">
                  {isDriver ? (
                    v ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 font-mono text-xs">
                        <Truck className="size-3.5" />
                        {v.plate} · {v.body}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Sin vehículo asignado</span>
                    )
                  ) : (
                    <span className="text-xs text-muted-foreground">No conduce</span>
                  )}
                </div>
                <span className="hidden lg:block">
                  <StatusBadge status={m.status} />
                </span>
                {isDriver ? (
                  <div className="col-span-3 flex gap-2 lg:col-span-1">
                    <GhostButton
                      className="px-3 py-1.5 text-xs"
                      disabled={m.kyc !== "VERIFIED" || v?.status === "IN_TRANSIT"}
                      onClick={() => {
                        setAssignFor(m.name);
                        setPick(v?.plate ?? "");
                      }}
                    >
                      <Link2 className="size-3.5" />
                      {v ? "Cambiar" : "Asignar vehículo"}
                    </GhostButton>
                    {v && v.status !== "IN_TRANSIT" && (
                      <GhostButton
                        className="px-3 py-1.5 text-xs"
                        onClick={() => unassign(m.name)}
                        aria-label="Desasignar"
                      >
                        <Unlink className="size-3.5" />
                      </GhostButton>
                    )}
                  </div>
                ) : (
                  <span />
                )}
              </div>
            );
          })}
          <p className="p-4 text-xs text-muted-foreground">
            Solo se puede asignar a choferes verificados un vehículo verificado, libre y cuya
            licencia requerida no supere la del chofer. Un vehículo en tránsito no se puede
            reasignar.
          </p>
        </div>
      )}

      {tab === "f" && (
        <>
          <div className="mb-4 rounded-2xl border bg-card p-5 text-sm">
            <p className="font-display font-semibold">¿Qué es un chofer freelancer?</p>
            <ul className="mt-2 grid gap-1 text-muted-foreground sm:grid-cols-2">
              <li>• Trabaja por su cuenta con su propio vehículo.</li>
              <li>
                • Debe tener KYC aprobado: cédula, licencia, certificado médico, RCV y título del
                vehículo.
              </li>
              <li>
                • Puede tomar cargas directamente o trabajar vinculado a tu empresa por viaje.
              </li>
              <li>
                • Cobra en su propio saldo escrow (35% de anticipo del neto) y solicita sus retiros.
              </li>
            </ul>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {freelancers.map((f) => (
              <div key={f.id} className="rounded-2xl border bg-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{f.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {f.id} · {f.cedula}
                    </p>
                  </div>
                  <StatusBadge status={f.status} />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">Vehículo propio</dt>
                    <dd className="font-mono">
                      {f.vehicle} · {f.body}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Licencia</dt>
                    <dd>{f.license.replace("_", " ")}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Calificación</dt>
                    <dd className="flex items-center gap-1">
                      {f.trips ? (
                        <>
                          <Star className="size-3.5 fill-current" />
                          {f.rating} · {f.trips} viajes
                        </>
                      ) : (
                        "Nuevo"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">KYC</dt>
                    <dd>
                      <StatusBadge status={f.kyc} />
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-muted-foreground">Zona</dt>
                    <dd>{f.zone}</dd>
                  </div>
                </dl>
                <div className="mt-4">
                  {f.linkedTo ? (
                    <p className="text-xs text-success">Vinculado a tu empresa</p>
                  ) : f.status === "PENDING_INVITE" ? (
                    <p className="text-xs text-muted-foreground">Esperando respuesta del chofer</p>
                  ) : (
                    <GhostButton
                      className="w-full py-1.5 text-xs"
                      disabled={f.kyc !== "VERIFIED"}
                      onClick={() =>
                        setFreelancers((fs) =>
                          fs.map((x) => (x.id === f.id ? { ...x, status: "PENDING_INVITE" } : x)),
                        )
                      }
                    >
                      <UserPlus className="size-3.5" />
                      {f.kyc === "VERIFIED" ? "Invitar a trabajar con la empresa" : "KYC pendiente"}
                    </GhostButton>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <Dialog open={assignFor !== null} onOpenChange={(o) => !o && setAssignFor(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Asignar vehículo a {assignFor}</DialogTitle>
          </DialogHeader>
          {eligible.length ? (
            <div className="grid gap-2">
              {eligible.map((v) => (
                <button
                  key={v.plate}
                  onClick={() => setPick(v.plate)}
                  className={cn(
                    "flex items-center justify-between rounded-xl border p-3 text-left text-sm transition",
                    pick === v.plate ? "border-primary ring-3 ring-ring/25" : "hover:bg-muted",
                  )}
                >
                  <span>
                    <span className="font-mono font-medium">{v.plate}</span> · {v.body}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {kg(v.weight)} · requiere {v.license.replace("_", " ")}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No hay vehículos libres y compatibles con la licencia de este chofer.
            </p>
          )}
          <DialogFooter>
            <GhostButton onClick={() => setAssignFor(null)}>Cancelar</GhostButton>
            <PrimaryButton disabled={!pick} onClick={assign}>
              Asignar
            </PrimaryButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">{label}</DialogTitle>
          </DialogHeader>
          {tab === "v" && (
            <div className="grid max-h-[70vh] gap-4 overflow-auto sm:grid-cols-2">
              <Field label="Placa" hint="Ej. A12BC3D (5-10 caracteres)">
                <TextInput
                  value={vehicleForm.plate}
                  onChange={(e) =>
                    setVehicleForm((f) => ({ ...f, plate: e.target.value.toUpperCase() }))
                  }
                  placeholder="A12BC3D"
                  className="uppercase"
                  maxLength={10}
                  required
                />
              </Field>
              <Field label="Carrocería">
                <SelectInput
                  value={vehicleForm.bodyType}
                  onChange={(e) =>
                    setVehicleForm((f) => ({
                      ...f,
                      bodyType: e.target.value as (typeof BODY_TYPES)[number],
                    }))
                  }
                  options={BODY_TYPES}
                />
              </Field>
              <Field label="Peso máximo (kg)">
                <TextInput
                  type="number"
                  min={1}
                  step="0.01"
                  value={vehicleForm.maxWeightKg}
                  onChange={(e) => setVehicleForm((f) => ({ ...f, maxWeightKg: e.target.value }))}
                  placeholder="12000"
                  required
                />
              </Field>
              <Field label="Volumen máximo (m³)">
                <TextInput
                  type="number"
                  min={0.1}
                  step="0.01"
                  value={vehicleForm.maxVolumeM3}
                  onChange={(e) => setVehicleForm((f) => ({ ...f, maxVolumeM3: e.target.value }))}
                  placeholder="45"
                  required
                />
              </Field>
              <Field label="Licencia requerida" className="sm:col-span-2">
                <SelectInput
                  value={vehicleForm.requiredLicenseGrade}
                  onChange={(e) =>
                    setVehicleForm((f) => ({
                      ...f,
                      requiredLicenseGrade: e.target.value as (typeof LICENSES)[number],
                    }))
                  }
                  options={LICENSES}
                />
              </Field>
            </div>
          )}
          {tab === "m" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cédula">
                <TextInput
                  value={memberForm.cedula}
                  onChange={(e) =>
                    setMemberForm((f) => ({ ...f, cedula: e.target.value.toUpperCase() }))
                  }
                  placeholder="V12345678"
                  className="uppercase"
                  required
                />
              </Field>
              <Field label="Email">
                <TextInput
                  type="email"
                  value={memberForm.email}
                  onChange={(e) => setMemberForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="chofer@empresa.com"
                  required
                />
              </Field>
              <Field label="Contraseña" hint="Mínimo 10 caracteres">
                <TextInput
                  type="password"
                  minLength={10}
                  value={memberForm.password}
                  onChange={(e) => setMemberForm((f) => ({ ...f, password: e.target.value }))}
                  required
                />
              </Field>
              <Field label="Teléfono (opcional)">
                <TextInput
                  type="tel"
                  value={memberForm.phone}
                  onChange={(e) => setMemberForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+584141234567"
                />
              </Field>
              <Field label="Rol">
                <select
                  className="w-full rounded-xl border bg-card px-3.5 py-2.5 text-sm outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/20 appearance-none"
                  value={memberForm.companyRole}
                  onChange={(e) =>
                    setMemberForm((f) => ({
                      ...f,
                      companyRole: e.target.value as
                        "COMPANY_DRIVER" | "FLEET_DISPATCHER" | "COMPANY_OWNER",
                    }))
                  }
                >
                  <option value="COMPANY_DRIVER">Chofer</option>
                  <option value="FLEET_DISPATCHER">Despachador</option>
                  <option value="COMPANY_OWNER">Propietario</option>
                </select>
              </Field>
              {memberForm.companyRole === "COMPANY_DRIVER" && (
                <Field label="Licencia">
                  <SelectInput
                    value={memberForm.licenseGrade}
                    onChange={(e) =>
                      setMemberForm((f) => ({
                        ...f,
                        licenseGrade: e.target.value as (typeof LICENSES)[number],
                      }))
                    }
                    options={LICENSES}
                  />
                </Field>
              )}
              <div className="sm:col-span-2">
                <IdentityPhotos />
              </div>
            </div>
          )}
          {tab === "f" && (
            <div className="grid gap-4">
              <Field
                label="Cédula o email del freelancer"
                hint="Debe estar registrado como freelancer y con KYC aprobado"
              >
                <TextInput
                  placeholder="V12345678"
                  value={invite ?? ""}
                  onChange={(e) => setInvite(e.target.value)}
                />
              </Field>
            </div>
          )}
          <DialogFooter>
            <GhostButton onClick={() => setOpen(false)}>Cancelar</GhostButton>
            <PrimaryButton
              disabled={vehicleMutation.isPending || memberMutation.isPending}
              onClick={() => {
                if (tab === "v") {
                  vehicleMutation.mutate();
                } else if (tab === "m") {
                  memberMutation.mutate();
                } else {
                  toast.info("Invitación de freelancer pendiente de endpoint dedicado.");
                  setOpen(false);
                }
              }}
            >
              {vehicleMutation.isPending || memberMutation.isPending
                ? "Guardando…"
                : tab === "f"
                  ? "Enviar invitación"
                  : "Guardar"}
            </PrimaryButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
