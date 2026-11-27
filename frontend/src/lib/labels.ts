export const COMPANY_ROLE_LABEL: Readonly<Record<string, string>> = {
  COMPANY_DRIVER: "Chofer",
  FLEET_DISPATCHER: "Despachador",
  COMPANY_OWNER: "Propietario",
};

export const LICENSE_LABEL: Readonly<Record<string, string>> = {
  "3ER_GRADO": "3er Grado",
  "4TO_GRADO": "4to Grado",
  "5TO_GRADO": "5to Grado",
  TITULO_SUPERIOR: "Título Superior",
};

export const STOP_CODE_LABEL: Readonly<Record<string, string>> = {
  REFUELING: "Combustible",
  MEAL_BREAK: "Alimentación",
  MANDATORY_REST: "Descanso obligatorio",
  MINOR_MECHANICAL: "Falla mecánica menor",
  CHECKPOINT_INSPECTION: "Alcabala / Inspección",
  OTHER: "Otro",
};

export const THREAT_LEVEL_LABEL: Readonly<Record<string, string>> = {
  SUSPICIOUS_ACTIVITY: "Actividad sospechosa (Bajo)",
  ROBBERY_ATTEMPT: "Intento de robo (Medio)",
  ROBBERY_IN_PROGRESS: "Robo en progreso (Alto)",
  ATTACK_CRITICAL: "Ataque crítico (Emergencia)",
};

export const SHIPMENT_STATUS_LABEL: Readonly<Record<string, string>> = {
  OPEN: "Abierta",
  MATCHED: "Con viaje compatible",
  IN_PROGRESS: "En curso",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
};

export const KYC_LABEL: Readonly<Record<string, string>> = {
  VERIFIED: "Verificado",
  PENDING_VERIFICATION: "Pendiente",
  PENDING_REVIEW: "En revisión",
  APPROVED: "Aprobado",
  REJECTED: "Rechazado",
};

export function labelOf(map: Readonly<Record<string, string>>, key: string): string {
  return map[key] ?? key;
}
