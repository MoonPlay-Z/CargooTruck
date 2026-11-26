// Mapa de compatibilidad frontend ↔ backend por rol (según la estructura lógica del sistema).
export type Integration = "LISTO" | "SOLO_POST" | "MOCK" | "FUTURO" | "PENDIENTE";
export type Module = {
  name: string;
  route?: string; // pantalla del frontend que lo cubre
  coverage: "COMPLETO" | "PARCIAL" | "PENDIENTE";
  functions: string[];
  endpoints: string[];
  integration: Integration;
  note?: string;
};
export type RoleSection = {
  id: string;
  title: string;
  who: string;
  modules: Module[];
  integrations: string[];
};

export const INTEGRATION_LABEL: Record<Integration, string> = {
  LISTO: "Endpoint disponible",
  SOLO_POST: "Acción disponible · sin consulta GET",
  MOCK: "Datos de ejemplo",
  FUTURO: "Requiere endpoint nuevo",
  PENDIENTE: "API existente · integración frontend pendiente",
};

export const SYSTEM: RoleSection[] = [
  {
    id: "publico",
    title: "Público",
    who: "Visitantes sin sesión",
    integrations: [
      "API REST (registro e identidad)",
      "Verificación de cédula",
      "Validación de dígito RIF",
      "JWT del backend en cookie HttpOnly",
    ],
    modules: [
      {
        name: "Iniciar sesión",
        route: "/login",
        coverage: "PARCIAL",
        integration: "LISTO",
        functions: ["Ingresar con cédula o email", "Seleccionar empresa"],
        endpoints: ["POST /auth/login", "GET /auth/me"],
        note: "Recuperación de contraseña aún no está disponible.",
      },
      {
        name: "Registro · Freelancer",
        route: "/registro/freelancer",
        coverage: "COMPLETO",
        integration: "LISTO",
        functions: ["Verificar cédula", "Precargar nombre legal", "Licencia y vehículo opcional"],
        endpoints: ["POST /identity/intent", "POST /identity/lookup", "POST /iam-kyc/freelance"],
      },
      {
        name: "Registro · Empresas",
        route: "/registro/empresa",
        coverage: "PARCIAL",
        integration: "LISTO",
        functions: [
          "Verificar formato y dígito del RIF",
          "Completar razón social y datos manualmente",
          "Perfil pendiente de KYC",
        ],
        endpoints: [
          "POST /iam-kyc/verify-rif",
          "POST /iam-kyc/shipper",
          "POST /iam-kyc/transport-company",
        ],
        note: "No consulta el registro SENIAT; el documento RIF se valida durante KYC.",
      },
      {
        name: "Salud del sistema",
        route: "/salud",
        coverage: "COMPLETO",
        integration: "LISTO",
        functions: ["Estado de API y tiempo real", "Mapa de compatibilidad"],
        endpoints: ["GET /health"],
        note: "El endpoint existe; la pantalla aún muestra el estado de conexión de forma estática.",
      },
    ],
  },
  {
    id: "shipper",
    title: "Empresa emisora",
    who: "Cliente que publica cargas",
    integrations: ["API REST de cargas y reservas", "Socket.IO para seguimiento", "Escrow"],
    modules: [
      {
        name: "Dashboard",
        route: "/app",
        coverage: "COMPLETO",
        integration: "MOCK",
        functions: ["Resumen de cargas y viajes", "Alertas recientes"],
        endpoints: [],
      },
      {
        name: "Publicar carga",
        route: "/app/cargas/nueva",
        coverage: "COMPLETO",
        integration: "LISTO",
        functions: [
          "Coordenadas, carrocería, peso, volumen, ventana y precio",
          "Dispara matching automático",
        ],
        endpoints: ["POST /shipments"],
      },
      {
        name: "Mis cargas",
        route: "/app/cargas",
        coverage: "COMPLETO",
        integration: "LISTO",
        functions: ["Listado y estado de cargas"],
        endpoints: ["GET /shipments"],
      },
      {
        name: "Mercado · Publicaciones propias",
        route: "/app/mercado",
        coverage: "PARCIAL",
        integration: "LISTO",
        functions: ["Consultar cargas propias", "Estado del matching automático"],
        endpoints: ["GET /shipments"],
        note: "No expone detalle de coincidencias ni reservas.",
      },
      {
        name: "Reservas",
        route: "/app/reservas",
        coverage: "COMPLETO",
        integration: "SOLO_POST",
        functions: ["Confirmar reserva"],
        endpoints: ["POST /bookings/confirm"],
        note: "Sin GET de reservas.",
      },
      {
        name: "Seguimiento de viaje",
        route: "/app/viajes",
        coverage: "COMPLETO",
        integration: "MOCK",
        functions: ["Avance en corredor", "ETA ajustada", "Cronología"],
        endpoints: [],
        note: "Posición vía Socket.IO.",
      },
    ],
  },
  {
    id: "owner",
    title: "Empresa transportista",
    who: "Dueño o despachador de flota",
    integrations: [
      "API REST de flota y despacho",
      "Escrow y retiros",
      "KYC documental",
      "Socket.IO operación",
    ],
    modules: [
      {
        name: "Dashboard",
        route: "/app",
        coverage: "COMPLETO",
        integration: "MOCK",
        functions: ["Viajes activos, saldo y alertas"],
        endpoints: [],
      },
      {
        name: "Mi empresa · Datos y verificación",
        route: "/app/empresa",
        coverage: "COMPLETO",
        integration: "PENDIENTE",
        functions: [
          "Estado KYC de la empresa",
          "Subir RIF y póliza",
          "Consultar estado documental",
        ],
        endpoints: ["POST /iam-kyc/documents", "GET /iam-kyc/documents"],
        note: "API de carga, presignado y consulta disponible; la pantalla aún usa datos de ejemplo.",
      },
      {
        name: "Mi empresa · Miembros",
        route: "/app/flota",
        coverage: "COMPLETO",
        integration: "SOLO_POST",
        functions: ["Agregar chofer o despachador"],
        endpoints: ["POST /fleet/members"],
      },
      {
        name: "Flota · Vehículos",
        route: "/app/flota",
        coverage: "COMPLETO",
        integration: "SOLO_POST",
        functions: ["Registrar vehículo", "Estado y KYC"],
        endpoints: ["POST /fleet/vehicles"],
      },
      {
        name: "Flota · Remolques",
        route: "/app/remolques",
        coverage: "COMPLETO",
        integration: "FUTURO",
        functions: ["Registrar remolque"],
        endpoints: [],
        note: "Sin endpoint de remolques.",
      },
      {
        name: "Mercado · Cargas abiertas",
        route: "/app/mercado",
        coverage: "PARCIAL",
        integration: "LISTO",
        functions: ["Consultar cargas abiertas", "Matching automático; sin postulación manual"],
        endpoints: ["GET /shipments"],
        note: "No expone detalle de coincidencias ni reservas.",
      },
      {
        name: "Viajes · Crear viaje",
        route: "/app/viajes/nuevo",
        coverage: "COMPLETO",
        integration: "SOLO_POST",
        functions: ["Crear viaje de ida"],
        endpoints: ["POST /trips/one-way"],
      },
      {
        name: "Viajes · Asignar unidad",
        route: "/app/viajes/nuevo",
        coverage: "COMPLETO",
        integration: "SOLO_POST",
        functions: ["Asignar y reasignar chofer/unidad"],
        endpoints: ["POST /fleet-dispatch/assign", "POST /fleet-dispatch/reassign"],
      },
      {
        name: "Viajes · Operación",
        route: "/app/viajes",
        coverage: "COMPLETO",
        integration: "MOCK",
        functions: ["Seguimiento y alertas por viaje"],
        endpoints: [],
      },
      {
        name: "Reservas y backhaul",
        route: "/app/cargas",
        coverage: "COMPLETO",
        integration: "SOLO_POST",
        functions: ["Confirmar reserva", "Retornos emparejados"],
        endpoints: ["POST /bookings/confirm"],
        note: "Sin GET de matching.",
      },
      {
        name: "Escrow y saldo",
        route: "/app/escrow",
        coverage: "COMPLETO",
        integration: "SOLO_POST",
        functions: ["Liberar anticipo 35%", "Saldo y retenido"],
        endpoints: ["POST /bookings/advance"],
      },
      {
        name: "Retiros",
        route: "/app/escrow",
        coverage: "COMPLETO",
        integration: "SOLO_POST",
        functions: ["Solicitar retiro con confirmación"],
        endpoints: ["POST /bookings/withdraw"],
      },
    ],
  },
  {
    id: "driver",
    title: "Chofer",
    who: "Chofer en ruta",
    integrations: ["Telemetría GPS", "Socket.IO", "Seguridad / amenazas"],
    modules: [
      {
        name: "Viaje activo",
        route: "/app/viajes/TR-2041",
        coverage: "COMPLETO",
        integration: "PENDIENTE",
        functions: ["GPS local y cálculo de ruta", "Telemetría no conectada"],
        endpoints: ["POST /telemetry"],
        note: "La API exige los IDs verificados de vehículo, viaje y chofer.",
      },
      {
        name: "Reportar parada",
        route: "/app/viajes/TR-2041",
        coverage: "COMPLETO",
        integration: "LISTO",
        functions: ["Justificar parada (sin editar previas)"],
        endpoints: ["POST /trips/:tripId/stops"],
      },
      {
        name: "Reanudar viaje",
        route: "/app/viajes/TR-2041",
        coverage: "COMPLETO",
        integration: "LISTO",
        functions: ["Reanudar tras parada"],
        endpoints: ["POST /trips/:tripId/resume"],
      },
      {
        name: "Reportar amenaza",
        route: "/app/viajes/TR-2041",
        coverage: "COMPLETO",
        integration: "LISTO",
        functions: ["Alerta de amenaza (modo silencioso)"],
        endpoints: ["POST /security/threats"],
      },
      {
        name: "Completar entrega",
        route: "/app/viajes/TR-2041",
        coverage: "COMPLETO",
        integration: "LISTO",
        functions: ["Validar PIN receptor (no se guarda)"],
        endpoints: ["POST /bookings/complete"],
      },
      {
        name: "GPS y telemetría",
        route: "/app/gps",
        coverage: "PARCIAL",
        integration: "PENDIENTE",
        functions: ["Navegación local", "Compartir posición deshabilitado"],
        endpoints: ["POST /telemetry"],
        note: "Faltan IDs de viaje, vehículo y chofer verificados.",
      },
    ],
  },
  {
    id: "admin",
    title: "Admin",
    who: "Operación y cumplimiento",
    integrations: ["Socket.IO torre de control", "KYC", "Motor de anomalías"],
    modules: [
      {
        name: "Torre de control",
        route: "/app/control",
        coverage: "COMPLETO",
        integration: "MOCK",
        functions: ["Mapa global de unidades", "Heartbeat"],
        endpoints: [],
      },
      {
        name: "Viajes y alertas",
        route: "/app/viajes",
        coverage: "COMPLETO",
        integration: "MOCK",
        functions: ["Listado de viajes con alertas"],
        endpoints: [],
        note: "Sin GET de alertas.",
      },
      {
        name: "Anomalías",
        route: "/app/anomalias",
        coverage: "COMPLETO",
        integration: "FUTURO",
        functions: ["Desvíos, paradas y velocidad"],
        endpoints: [],
        note: "Sin endpoint de anomalías.",
      },
      {
        name: "Seguridad",
        route: "/app/seguridad",
        coverage: "COMPLETO",
        integration: "MOCK",
        functions: ["Amenazas activas y respuesta"],
        endpoints: [],
      },
      {
        name: "Aprobación KYC",
        route: "/app/kyc",
        coverage: "PARCIAL",
        integration: "PENDIENTE",
        functions: [
          "Cola de documentos PENDING_REVIEW",
          "Aprobar o rechazar con motivo",
          "Aprobar perfil con documentos vigentes",
        ],
        endpoints: [
          "GET /admin/kyc/documents",
          "POST /admin/kyc/documents/review",
          "POST /admin/kyc/approve",
        ],
        note: "La revisión documental está disponible en la API; la interfaz de revisión sigue pendiente.",
      },
    ],
  },
];

export function coverageSummary(sections: RoleSection[] = SYSTEM) {
  const all = sections.flatMap((s) => s.modules);
  const done = all.filter((m) => m.coverage === "COMPLETO").length;
  return { total: all.length, done, pct: Math.round((done / all.length) * 100) };
}
