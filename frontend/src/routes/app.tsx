import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  LayoutDashboard,
  Package,
  Building2,
  Container,
  PlusCircle,
  ClipboardCheck,
  AlertTriangle,
  ShieldAlert,
  Truck,
  Route as RouteIcon,
  Wallet,
  Radar,
  ShieldCheck,
  Navigation,
  Boxes,
  LogOut,
  Menu,
  X,
  MapPinned,
  LocateFixed,
  Globe,
  Bell,
} from "lucide-react";
import { RoleContext } from "@/lib/role";
import { ROLE_LABEL, type Role } from "@/lib/mock";
import { cn } from "@/lib/utils";
import { getBackendSession, logoutFromBackend } from "@/lib/backend.functions";
import { PermissionsGateModal } from "@/components/app/PermissionsGateModal";

export const Route = createFileRoute("/app")({
  // Conserva el destino (p. ej. el viaje abierto desde un QR) para volver a él
  // después del inicio de sesión en el teléfono del chofer.
  loader: async ({ location }) => {
    const actor = await getBackendSession();
    if (!actor) throw redirect({ to: "/login", search: { next: location.href } });
    return actor;
  },
  head: () => ({ meta: [{ title: "Panel — CargooTruck" }] }),
  component: AppLayout,
});

type NavItem = { to: string; label: string; icon: typeof Package };
const NAV: Record<Role, NavItem[]> = {
  SHIPPER: [
    { to: "/app", label: "Dashboard", icon: LayoutDashboard },
    { to: "/app/cargas/nueva", label: "Publicar carga", icon: PlusCircle },
    { to: "/app/mercado", label: "Mercado global", icon: Globe },
    { to: "/app/cargas", label: "Mis cargas", icon: Package },
    { to: "/app/reservas", label: "Reservas", icon: ClipboardCheck },
    { to: "/app/viajes", label: "Seguimiento", icon: RouteIcon },
    { to: "/app/rastreo", label: "Rastreo y flota", icon: Radar },
  ],
  OWNER: [
    { to: "/app", label: "Dashboard", icon: LayoutDashboard },
    { to: "/app/empresa", label: "Mi empresa", icon: Building2 },
    { to: "/app/flota", label: "Flota y miembros", icon: Truck },
    { to: "/app/remolques", label: "Remolques", icon: Container },
    { to: "/app/mercado", label: "Mercado global", icon: Globe },
    { to: "/app/viajes/nuevo", label: "Crear viaje", icon: PlusCircle },
    { to: "/app/viajes", label: "Viajes", icon: RouteIcon },
    { to: "/app/rutas", label: "Rutas y retornos", icon: MapPinned },
    { to: "/app/gps", label: "Vehículos en vivo", icon: LocateFixed },
    { to: "/app/rastreo", label: "Rastreo y flota", icon: Radar },
    { to: "/app/notificaciones", label: "Notificaciones", icon: Bell },
    { to: "/app/cargas", label: "Reservas y backhaul", icon: Package },
    { to: "/app/escrow", label: "Escrow y retiros", icon: Wallet },
  ],
  DRIVER: [
    { to: "/app/viajes", label: "Viajes asignados", icon: Navigation },
    { to: "/app/notificaciones", label: "Notificaciones", icon: Bell },
    { to: "/app/mercado", label: "Mercado global", icon: Globe },
    { to: "/app/gps", label: "Modo ruta GPS", icon: LocateFixed },
    { to: "/app/rastreo", label: "Rastreo y flota", icon: Radar },
    { to: "/app/espacio", label: "Espacio libre", icon: Boxes },
  ],
  ADMIN: [
    { to: "/app/control", label: "Torre de control", icon: Radar },
    { to: "/app/mercado", label: "Mercado global", icon: Globe },
    { to: "/app/viajes", label: "Viajes y alertas", icon: RouteIcon },
    { to: "/app/rastreo", label: "Rastreo y flota", icon: LocateFixed },
    { to: "/app/anomalias", label: "Anomalías", icon: AlertTriangle },
    { to: "/app/seguridad", label: "Seguridad", icon: ShieldAlert },
    { to: "/app/kyc", label: "Aprobación KYC", icon: ShieldCheck },
  ],
};

function AppLayout() {
  const actor = Route.useLoaderData();
  const role: Role =
    actor.globalRole === "SHIPPER"
      ? "SHIPPER"
      : actor.globalRole === "ADMIN"
        ? "ADMIN"
        : actor.companyRoles.includes("COMPANY_OWNER") ||
            actor.companyRoles.includes("FLEET_DISPATCHER")
          ? "OWNER"
          : "DRIVER";
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const logout = useServerFn(logoutFromBackend);

  const sidebar = (
    <aside className="flex h-full w-64 flex-col overflow-y-auto bg-sidebar p-4 text-sidebar-foreground">
      <Link to="/" className="flex items-center gap-2 px-2 py-3">
        <span className="grid size-8 place-items-center rounded-lg bg-sidebar-primary font-display text-sm font-bold text-sidebar-primary-foreground">
          CT
        </span>
        <span className="font-display font-semibold">CargooTruck</span>
      </Link>
      <nav className="mt-6 flex flex-1 flex-col gap-1">
        {NAV[role].map((item) => {
          const active =
            item.to === "/app"
              ? pathname === "/app" || pathname === "/app/"
              : pathname === item.to ||
                (pathname.startsWith(item.to + "/") && item.to !== "/app/viajes") ||
                pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "opacity-75 hover:bg-sidebar-accent/60 hover:opacity-100",
              )}
            >
              <item.icon className="size-4 shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="rounded-xl border border-sidebar-border p-3">
        <p className="truncate text-sm font-medium">{actor.companyId ?? actor.userId}</p>
        <p className="text-xs opacity-60">{ROLE_LABEL[role]}</p>
        <button
          type="button"
          onClick={async () => {
            await logout();
            await navigate({ to: "/login" });
          }}
          className="mt-3 flex items-center gap-2 text-xs opacity-70 hover:opacity-100"
        >
          <LogOut className="size-3.5" />
          Cerrar sesión
        </button>
      </div>
    </aside>
  );

  return (
    <RoleContext.Provider value={{ role }}>
      <PermissionsGateModal />
      <div className="flex min-h-screen bg-background">
        <div className="sticky top-0 hidden h-screen lg:block">{sidebar}</div>
        {open && (
          <div className="fixed inset-0 z-[2000] flex lg:hidden">
            {sidebar}
            <button
              aria-label="Cerrar menú"
              className="flex-1 bg-primary/40"
              onClick={() => setOpen(false)}
            />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <header className="flex items-center justify-between border-b px-4 py-3 lg:hidden">
            <button aria-label="Abrir menú" onClick={() => setOpen(true)}>
              <Menu className="size-5" />
            </button>
            <span className="font-display font-semibold">CargooTruck</span>
            <X className="size-5 opacity-0" />
          </header>
          <div
            role="status"
            className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-900 dark:text-amber-200"
          >
            Sesión autenticada por el backend. Flota, viajes, cargas, reservas, escrow, telemetría,
            anomalías y KYC consultan datos reales de la API.
          </div>
          <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">
            <Outlet />
          </main>
        </div>
      </div>
    </RoleContext.Provider>
  );
}
