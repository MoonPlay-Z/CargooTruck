// Datos de ejemplo hasta conectar la API REST del backend.
export type Role = "SHIPPER" | "OWNER" | "DRIVER" | "ADMIN";

export const ROLE_LABEL: Record<Role, string> = {
  SHIPPER: "Empresa emisora",
  OWNER: "Empresa transportista",
  DRIVER: "Chofer",
  ADMIN: "Admin",
};

export const BODY_TYPES = [
  "CAVA",
  "PLATAFORMA",
  "GRANELERO",
  "CHUTO",
  "350",
  "NPR",
  "GANDOLA",
] as const;
export const LICENSES = ["3ER_GRADO", "4TO_GRADO", "5TO_GRADO", "TITULO_SUPERIOR"] as const;

export type Trip = {
  id: string;
  origin: string;
  destination: string;
  status: string;
  eta: string;
  etaAdj?: string;
  plate: string;
  driver: string;
  cargo: string;
  weight: number;
  price: number;
  progress: number;
  escrow: string;
  backhaul?: string;
  alerts: number;
};

export const trips: Trip[] = [
  {
    id: "TR-2041",
    origin: "Valencia",
    destination: "Barquisimeto",
    status: "IN_TRANSIT",
    eta: "14:20",
    etaAdj: "14:45",
    plate: "A12BC3D",
    driver: "Luis Pérez",
    cargo: "Alimentos refrigerados",
    weight: 12500,
    price: 1850,
    progress: 62,
    escrow: "ADVANCE_RELEASED",
    backhaul: "CONFIRMED",
    alerts: 1,
  },
  {
    id: "TR-2038",
    origin: "Caracas",
    destination: "Puerto La Cruz",
    status: "EN_ROUTE_TO_PICKUP",
    eta: "09:10",
    plate: "B45KL9M",
    driver: "María Gómez",
    cargo: "Material de construcción",
    weight: 22000,
    price: 2400,
    progress: 12,
    escrow: "HELD",
    alerts: 0,
  },
  {
    id: "TR-2033",
    origin: "Maracaibo",
    destination: "Valencia",
    status: "STOPPED",
    eta: "18:00",
    etaAdj: "19:30",
    plate: "C78PQ2R",
    driver: "José Ramírez",
    cargo: "Granos a granel",
    weight: 28000,
    price: 3100,
    progress: 41,
    escrow: "HELD",
    alerts: 2,
  },
  {
    id: "TR-2029",
    origin: "Puerto Cabello",
    destination: "Caracas",
    status: "DELIVERED",
    eta: "11:00",
    plate: "D90ST4U",
    driver: "Ana Torres",
    cargo: "Contenedor seco",
    weight: 18000,
    price: 1600,
    progress: 100,
    escrow: "RELEASED",
    alerts: 0,
  },
];

export const shipments = [
  {
    id: "SH-881",
    route: "Valencia → Barquisimeto",
    body: "CAVA",
    weight: 12500,
    price: 1850,
    status: "IN_PROGRESS",
    window: "25 nov · 06:00–09:00",
  },
  {
    id: "SH-879",
    route: "Barquisimeto → Valencia",
    body: "CAVA",
    weight: 8000,
    price: 950,
    status: "MATCHED",
    window: "26 nov · 08:00–12:00",
  },
  {
    id: "SH-874",
    route: "Caracas → Mérida",
    body: "PLATAFORMA",
    weight: 15000,
    price: 2900,
    status: "OPEN",
    window: "28 nov · 05:00–08:00",
  },
  {
    id: "SH-860",
    route: "Puerto Cabello → Caracas",
    body: "GANDOLA",
    weight: 18000,
    price: 1600,
    status: "COMPLETED",
    window: "20 nov · 07:00–10:00",
  },
];

export const vehicles = [
  {
    plate: "A12BC3D",
    body: "CAVA",
    weight: 14000,
    volume: 45,
    license: "5TO_GRADO",
    driver: "Luis Pérez",
    status: "IN_TRANSIT",
    kyc: "VERIFIED",
  },
  {
    plate: "B45KL9M",
    body: "PLATAFORMA",
    weight: 24000,
    volume: 60,
    license: "5TO_GRADO",
    driver: "María Gómez",
    status: "ASSIGNED",
    kyc: "VERIFIED",
  },
  {
    plate: "C78PQ2R",
    body: "GRANELERO",
    weight: 30000,
    volume: 70,
    license: "TITULO_SUPERIOR",
    driver: "José Ramírez",
    status: "IN_TRANSIT",
    kyc: "VERIFIED",
  },
  {
    plate: "E11WX5Y",
    body: "NPR",
    weight: 4500,
    volume: 18,
    license: "4TO_GRADO",
    driver: "—",
    status: "AVAILABLE_IDLE",
    kyc: "PENDING_VERIFICATION",
  },
  {
    plate: "F22YZ6A",
    body: "350",
    weight: 3500,
    volume: 12,
    license: "3ER_GRADO",
    driver: "—",
    status: "MAINTENANCE",
    kyc: "VERIFIED",
  },
];

export const members = [
  {
    name: "Luis Pérez",
    role: "COMPANY_DRIVER",
    license: "5TO_GRADO",
    status: "ON_TRIP",
    kyc: "VERIFIED",
  },
  {
    name: "María Gómez",
    role: "COMPANY_DRIVER",
    license: "5TO_GRADO",
    status: "ON_TRIP",
    kyc: "VERIFIED",
  },
  {
    name: "Carla Medina",
    role: "FLEET_DISPATCHER",
    license: "—",
    status: "AVAILABLE",
    kyc: "VERIFIED",
  },
  {
    name: "Pedro Silva",
    role: "COMPANY_DRIVER",
    license: "4TO_GRADO",
    status: "MANDATORY_REST",
    kyc: "PENDING_VERIFICATION",
  },
];

export const alerts = [
  {
    id: 1,
    type: "UNJUSTIFIED_STOP",
    trip: "TR-2033",
    level: "HIGH",
    time: "hace 4 min",
    text: "Parada no justificada de 38 min en Carora",
  },
  {
    id: 2,
    type: "ROUTE_DEVIATION",
    trip: "TR-2041",
    level: "MEDIUM",
    time: "hace 12 min",
    text: "Desvío de 2,1 km del corredor",
  },
  {
    id: 3,
    type: "HEARTBEAT_LOST",
    trip: "TR-2033",
    level: "CRITICAL",
    time: "hace 1 min",
    text: "Sin señal de telemetría hace 6 min",
  },
  {
    id: 4,
    type: "AUTO_ANOMALY_DETECTED",
    trip: "TR-2038",
    level: "LOW",
    time: "hace 30 min",
    text: "Velocidad promedio inusual",
  },
];

export const kycQueue = [
  {
    type: "CARRIER_COMPANY",
    id: "J401234567",
    name: "Transportes Llanos C.A.",
    docs: { RIF: "APPROVED", CARGO_POLICY: "PENDING_REVIEW" },
  },
  {
    type: "MEMBER",
    id: "V18234567",
    name: "Pedro Silva",
    docs: { DRIVER_LICENSE: "APPROVED", MEDICAL_CERT: "PENDING_REVIEW" },
  },
  {
    type: "VEHICLE",
    id: "E11WX5Y",
    name: "NPR · E11WX5Y",
    docs: { RCV: "PENDING_REVIEW", VEHICLE_TITLE: "REJECTED" },
  },
  {
    type: "TRAILER",
    id: "T55GH7J",
    name: "Remolque plataforma",
    docs: { TRAILER_TITLE: "PENDING_REVIEW" },
  },
];

export const usd = (n: number) =>
  new Intl.NumberFormat("es-VE", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
export const kg = (n: number) => `${new Intl.NumberFormat("es-VE").format(n)} kg`;

export const trailers = [
  {
    plate: "T55GH7J",
    body: "PLATAFORMA",
    weight: 26000,
    volume: 0,
    linkedTo: "B45KL9M",
    kyc: "PENDING_VERIFICATION",
  },
  { plate: "T61KM2P", body: "CAVA", weight: 22000, volume: 68, linkedTo: "—", kyc: "VERIFIED" },
];

export const bookings = [
  {
    id: "BK-512",
    shipment: "SH-881",
    route: "Valencia → Barquisimeto",
    carrier: "Transportes Llanos",
    price: 1850,
    status: "CONFIRMED",
    backhaul: false,
  },
  {
    id: "BK-509",
    shipment: "SH-879",
    route: "Barquisimeto → Valencia",
    carrier: "Transportes Llanos",
    price: 950,
    status: "PENDING_ASSIGNMENT",
    backhaul: true,
  },
  {
    id: "BK-497",
    shipment: "SH-860",
    route: "Puerto Cabello → Caracas",
    carrier: "Fletes Centro",
    price: 1600,
    status: "COMPLETED",
    backhaul: false,
  },
];

export const threats = [
  {
    id: "TH-07",
    trip: "TR-2033",
    driver: "José Ramírez",
    kind: "Intento de asalto",
    place: "Carora, Lara",
    time: "hace 3 min",
    status: "OPEN",
    silent: true,
  },
  {
    id: "TH-05",
    trip: "TR-2017",
    driver: "Ana Torres",
    kind: "Alcabala irregular",
    place: "Tinaquillo, Cojedes",
    time: "ayer 21:40",
    status: "RESOLVED",
    silent: false,
  },
];

export type Freelancer = {
  id: string;
  name: string;
  cedula: string;
  license: string;
  vehicle: string;
  body: string;
  status: string;
  kyc: string;
  rating: number;
  trips: number;
  zone: string;
  linkedTo?: string;
};
export const freelancers: Freelancer[] = [
  {
    id: "FL-104",
    name: "Ramón Castillo",
    cedula: "V15678234",
    license: "5TO_GRADO",
    vehicle: "G33HJ8K",
    body: "CHUTO",
    status: "AVAILABLE",
    kyc: "VERIFIED",
    rating: 4.8,
    trips: 132,
    zone: "Centro · Carabobo",
  },
  {
    id: "FL-099",
    name: "Yelitza Rojas",
    cedula: "V20456781",
    license: "4TO_GRADO",
    vehicle: "H44LM9N",
    body: "NPR",
    status: "ON_TRIP",
    kyc: "VERIFIED",
    rating: 4.6,
    trips: 58,
    zone: "Capital · Miranda",
    linkedTo: "Transportes Llanos",
  },
  {
    id: "FL-087",
    name: "Daniel Ortiz",
    cedula: "V17890345",
    license: "5TO_GRADO",
    vehicle: "J55NP1Q",
    body: "CAVA",
    status: "AVAILABLE",
    kyc: "PENDING_VERIFICATION",
    rating: 0,
    trips: 0,
    zone: "Occidente · Zulia",
  },
];
