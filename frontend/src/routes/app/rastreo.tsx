import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Radar, Settings, Truck, UserCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Stat } from "@/components/app/PageHeader";
import { Card, PrimaryButton, SelectInput } from "@/components/app/Field";
import { LiveMap } from "@/components/app/LiveMap";
import {
  getTrackingDirectory,
  updateTrackingConfig,
  type TrackingConfigView,
} from "@/lib/operations.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/rastreo")({
  head: () => ({ meta: [{ title: "Rastreo y disponibilidad — CargooTruck" }] }),
  component: Rastreo,
});

type TruckFilter = "ALL" | "AVAILABLE" | "PENDING_DELIVERY";
type UserFilter = "ALL" | "CARRIER_COMPANY" | "FREELANCER" | "SHIPPER";

const AVAILABILITY_LABEL: Record<"AVAILABLE" | "PENDING_DELIVERY" | "UNAVAILABLE", string> = {
  AVAILABLE: "Disponible",
  PENDING_DELIVERY: "Con tarea pendiente",
  UNAVAILABLE: "No disponible",
};

const PHASE_LABEL: Record<"SALIDA" | "REGRESANDO" | "EN_BASE", string> = {
  SALIDA: "Saliendo",
  REGRESANDO: "Ya regresando",
  EN_BASE: "En base",
};

function Rastreo() {
  const fetchDirectory = useServerFn(getTrackingDirectory);
  const saveConfig = useServerFn(updateTrackingConfig);
  const queryClient = useQueryClient();

  const [truckFilter, setTruckFilter] = useState<TruckFilter>("ALL");
  const [userFilter, setUserFilter] = useState<UserFilter>("ALL");
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ["tracking-directory"],
    queryFn: () => fetchDirectory(),
    refetchInterval: (q) => (q.state.data?.config.refreshIntervalSec ?? 15) * 1000,
  });

  const [draft, setDraft] = useState<TrackingConfigView>({
    trackingEnabled: true,
    shareLiveLocation: true,
    showAffiliation: true,
    showTruckAvailability: true,
    refreshIntervalSec: 15,
    updatedAt: null,
  });

  useEffect(() => {
    if (query.data?.config) {
      setDraft(query.data.config);
    }
  }, [query.data?.config]);

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const updated = await saveConfig({
        data: {
          trackingEnabled: draft.trackingEnabled,
          shareLiveLocation: draft.shareLiveLocation,
          showAffiliation: draft.showAffiliation,
          showTruckAvailability: draft.showTruckAvailability,
          refreshIntervalSec: draft.refreshIntervalSec,
        },
      });
      setDraft(updated);
      await queryClient.invalidateQueries({ queryKey: ["tracking-directory"] });
      toast.success("Configuración de rastreo guardada");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la configuración.");
    } finally {
      setSaving(false);
    }
  };

  const trucks = query.data?.trucks ?? [];
  const users = query.data?.users ?? [];

  const availableTrucks = trucks.filter((t) => t.availabilityStatus === "AVAILABLE").length;
  const pendingTrucks = trucks.filter((t) => t.availabilityStatus === "PENDING_DELIVERY").length;
  const freelancerCount = users.filter((u) => u.affiliation === "FREELANCER").length;
  const companyDriversCount = users.filter((u) => u.affiliation === "CARRIER_COMPANY").length;

  const filteredTrucks = trucks.filter((t) =>
    truckFilter === "ALL" ? true : t.availabilityStatus === truckFilter,
  );
  const filteredUsers = users.filter((u) =>
    userFilter === "ALL" ? true : u.affiliation === userFilter,
  );

  // Solo mostrar en el mapa choferes que tengan vehículo asignado + oficinas físicas de transportistas
  const truckMarkers = trucks
    .filter((t) => t.location !== null && (t.driverCedula !== null || t.driverName !== null))
    .map((t) => ({
      id: t.plate,
      plate: t.plate,
      lat: t.location!.lat,
      lng: t.location!.lng,
      speed: 0,
      heading: 0,
      driverName: t.driverName ?? t.driverCedula,
      bodyType: t.bodyType,
      availabilityLabel: AVAILABILITY_LABEL[t.availabilityStatus],
      tripPhaseLabel: PHASE_LABEL[t.tripPhase],
      markerKind: "TRUCK" as const,
    }));
  const officeMarkers = (query.data?.offices ?? []).map((o) => ({
    id: `office-${o.companyRif}`,
    plate: o.officeAddress ?? o.companyRif,
    lat: o.location.lat,
    lng: o.location.lng,
    speed: 0,
    heading: 0,
    markerKind: "OFFICE" as const,
    officeName: o.companyName ?? o.companyRif,
  }));
  const mapVehicles = [...truckMarkers, ...officeMarkers];

  return (
    <>
      <PageHeader
        eyebrow="Rastreo en vivo y flota"
        title="Rastreo, usuarios y camiones"
      />

      {query.isLoading && <p className="text-sm text-muted-foreground">Cargando rastreo…</p>}
      {query.isError && (
        <Card role="alert" className="mb-4 text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : "Error cargando datos de rastreo."}
        </Card>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Camiones disponibles" value={String(availableTrucks)} />
        <Stat label="Con carga pendiente" value={String(pendingTrucks)} />
        <Stat label="Choferes de transportista" value={String(companyDriversCount)} />
        <Stat label="Choferes freelancer" value={String(freelancerCount)} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <Settings className="size-4" />
            <h2 className="font-semibold">Configuración de rastreo</h2>
          </div>
          <div className="space-y-3 text-sm">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <p className="font-medium">Visible en el directorio de usuarios</p>
                <p className="text-xs text-muted-foreground">
                  Permite que otros usuarios de la app vean tu presencia activa.
                </p>
              </div>
              <input
                type="checkbox"
                className="size-4"
                checked={draft.trackingEnabled}
                onChange={(e) => setDraft({ ...draft, trackingEnabled: e.target.checked })}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <p className="font-medium">Compartir ubicación GPS en vivo</p>
                <p className="text-xs text-muted-foreground">
                  Muestra tu posición en el mapa mientras estás en ruta.
                </p>
              </div>
              <input
                type="checkbox"
                className="size-4"
                checked={draft.shareLiveLocation}
                onChange={(e) => setDraft({ ...draft, shareLiveLocation: e.target.checked })}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <p className="font-medium">Mostrar afiliación (transportista / freelancer)</p>
                <p className="text-xs text-muted-foreground">
                  Indica a qué empresa transportista perteneces o si eres freelancer.
                </p>
              </div>
              <input
                type="checkbox"
                className="size-4"
                checked={draft.showAffiliation}
                onChange={(e) => setDraft({ ...draft, showAffiliation: e.target.checked })}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <p className="font-medium">Mostrar disponibilidad de camiones</p>
                <p className="text-xs text-muted-foreground">
                  Permite a emisores y receptores ver camiones libres o con carga pendiente.
                </p>
              </div>
              <input
                type="checkbox"
                className="size-4"
                checked={draft.showTruckAvailability}
                onChange={(e) => setDraft({ ...draft, showTruckAvailability: e.target.checked })}
              />
            </label>
            <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
              <span className="font-medium">Actualización automática</span>
              <SelectInput
                value={String(draft.refreshIntervalSec)}
                onChange={(e) =>
                  setDraft({ ...draft, refreshIntervalSec: Number(e.target.value) })
                }
                options={["5", "15", "30", "60", "120"]}
              />
            </div>
          </div>
          <PrimaryButton
            type="button"
            className="mt-4 w-full"
            disabled={saving}
            onClick={handleSaveConfig}
          >
            {saving ? "Guardando…" : "Guardar configuración"}
          </PrimaryButton>
        </Card>

        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between border-b px-5 py-3">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Radar className="size-4" />
              Mapa de camiones con posición ({mapVehicles.length})
            </span>
            <span className="text-xs text-muted-foreground">
              Refresco cada {draft.refreshIntervalSec} s
            </span>
          </div>
          <div className="h-[360px]">
            <LiveMap me={null} path={[]} vehicles={mapVehicles} follow={false} />
          </div>
        </Card>
      </div>

      {draft.showTruckAvailability && (
        <Card className="mb-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-semibold">
              <Truck className="size-4" />
              Camiones y disponibilidad de entrega ({filteredTrucks.length})
            </h2>
            <div className="flex flex-wrap gap-2 text-xs">
              {(
                [
                  ["ALL", "Todos"],
                  ["AVAILABLE", "Disponibles"],
                  ["PENDING_DELIVERY", "Con carga pendiente por entregar"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTruckFilter(key)}
                  className={cn(
                    "rounded-full border px-3 py-1 font-medium",
                    truckFilter === key ? "bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {filteredTrucks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay camiones en esta categoría.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredTrucks.map((t) => (
                <div key={t.plate} className="rounded-xl border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-semibold">
                        {t.plate} · {t.bodyType}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Capacidad: {Number(t.maxWeightKg).toLocaleString("es-VE")} kg
                        {t.maxVolumeM3 ? ` · ${t.maxVolumeM3} m³` : ""}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-medium",
                        t.availabilityStatus === "AVAILABLE" &&
                          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                        t.availabilityStatus === "PENDING_DELIVERY" &&
                          "bg-amber-500/15 text-amber-800 dark:text-amber-300",
                        t.availabilityStatus === "UNAVAILABLE" && "bg-muted text-muted-foreground",
                      )}
                    >
                      {AVAILABILITY_LABEL[t.availabilityStatus]} · {PHASE_LABEL[t.tripPhase]}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                    <p className="flex items-center gap-1.5">
                      <Building2 className="size-3.5" />
                      {t.isFreelanceSolo
                        ? "Chofer Freelancer (unidad propia)"
                        : `Transportista: ${t.carrierCompanyName ?? t.carrierCompanyRif}`}
                    </p>
                    {t.driverName || t.driverCedula ? (
                      <p className="flex items-center gap-1.5">
                        <UserCheck className="size-3.5" />
                        Chofer: {t.driverName ?? t.driverCedula}
                      </p>
                    ) : null}
                    {t.activeTripId && (
                      <p>
                        Viaje activo:{" "}
                        <Link
                          to="/app/viajes/$tripId"
                          params={{ tripId: t.activeTripId }}
                          className="underline"
                        >
                          {t.activeTripId.slice(0, 8)} ({t.activeTripStatus})
                        </Link>
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Users className="size-4" />
            Usuarios usando la app ({filteredUsers.length})
          </h2>
          <div className="flex flex-wrap gap-2 text-xs">
            {(
              [
                ["ALL", "Todos"],
                ["CARRIER_COMPANY", "Choferes de transportista"],
                ["FREELANCER", "Choferes freelancer"],
                ["SHIPPER", "Empresas emisoras"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setUserFilter(key)}
                className={cn(
                  "rounded-full border px-3 py-1 font-medium",
                  userFilter === key ? "bg-primary text-primary-foreground" : "bg-card",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {filteredUsers.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay usuarios visibles con este filtro.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredUsers.map((u) => (
              <div key={`${u.cedula}-${u.carrierCompanyRif ?? "none"}`} className="rounded-xl border p-3.5">
                <p className="font-semibold">{u.fullName ?? u.cedula}</p>
                <p className="font-mono text-xs text-muted-foreground">{u.cedula}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {u.affiliation === "FREELANCER" && (
                    <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-medium text-sky-800 dark:text-sky-300">
                      Chofer Freelancer
                    </span>
                  )}
                  {u.affiliation === "CARRIER_COMPANY" && (
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-medium">
                      Transportista: {u.carrierCompanyName ?? u.carrierCompanyRif}
                    </span>
                  )}
                  {u.affiliation === "SHIPPER" && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium">
                      Empresa emisora / receptora
                    </span>
                  )}
                  {u.affiliation === "ADMIN" && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 font-medium">
                      Administrador
                    </span>
                  )}
                  {u.driverStatus && (
                    <span className="rounded-full border px-2 py-0.5 text-muted-foreground">
                      {u.driverStatus}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
