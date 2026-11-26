// Emparejamiento de solicitudes con camiones de regreso (vista previa; el backend decide).
export type Stop = { city: string; kind: "PICKUP" | "DROP"; note?: string };
export type ReturnTruck = {
  id: string;
  plate: string;
  driver: string;
  path: string[];
  freeKg: number;
  freeM3: number;
};
export type Request = {
  id: string;
  shipper: string;
  from: string;
  to: string;
  kg: number;
  m3: number;
  price: number;
};

/** Una solicitud coincide si recoge y entrega en ciudades del recorrido, en ese orden, y cabe en el espacio libre. */
export function matches(truck: ReturnTruck, req: Request): boolean {
  const a = truck.path.indexOf(req.from);
  const b = truck.path.indexOf(req.to);
  return a >= 0 && b > a && req.kg <= truck.freeKg && req.m3 <= truck.freeM3;
}

/** Asigna solicitudes en orden mientras quede espacio. */
export function assign(truck: ReturnTruck, reqs: Request[]): Request[] {
  let kg = truck.freeKg,
    m3 = truck.freeM3;
  const out: Request[] = [];
  for (const r of reqs) {
    if (matches({ ...truck, freeKg: kg, freeM3: m3 }, r)) {
      out.push(r);
      kg -= r.kg;
      m3 -= r.m3;
    }
  }
  return out;
}

export const CITIES = [
  "Caracas",
  "Maracay",
  "Valencia",
  "Puerto Cabello",
  "San Carlos",
  "Barquisimeto",
  "Acarigua",
  "Barinas",
  "Mérida",
  "Maracaibo",
  "Puerto La Cruz",
  "Barcelona",
  "Maturín",
];

export const returnTrucks: ReturnTruck[] = [
  {
    id: "TR-2041",
    plate: "A12BC3D",
    driver: "Luis Pérez",
    path: ["Barquisimeto", "San Carlos", "Valencia", "Maracay", "Caracas"],
    freeKg: 9000,
    freeM3: 30,
  },
  {
    id: "TR-2033",
    plate: "C78PQ2R",
    driver: "José Ramírez",
    path: ["Valencia", "Puerto Cabello", "Barquisimeto", "Maracaibo"],
    freeKg: 6000,
    freeM3: 18,
  },
];

export const openRequests: Request[] = [
  {
    id: "SOL-301",
    shipper: "Distribuidora Lara",
    from: "Barquisimeto",
    to: "Valencia",
    kg: 4000,
    m3: 12,
    price: 620,
  },
  {
    id: "SOL-302",
    shipper: "Agro San Carlos",
    from: "San Carlos",
    to: "Caracas",
    kg: 3500,
    m3: 10,
    price: 540,
  },
  {
    id: "SOL-303",
    shipper: "Textiles Maracay",
    from: "Maracay",
    to: "Valencia",
    kg: 1200,
    m3: 5,
    price: 180,
  },
  {
    id: "SOL-304",
    shipper: "Puerto Sur",
    from: "Puerto Cabello",
    to: "Maracaibo",
    kg: 5000,
    m3: 14,
    price: 780,
  },
  {
    id: "SOL-305",
    shipper: "Frío Andino",
    from: "Caracas",
    to: "Mérida",
    kg: 7000,
    m3: 20,
    price: 1300,
  },
];
