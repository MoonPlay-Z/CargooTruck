/** Runner SQL mínimo: la capa de aplicación NO conoce TypeORM. */
export interface SqlRunner {
  query(sql: string, parameters?: readonly unknown[]): Promise<unknown>;
}

/** Tablas sobre las que está permitido tomar `FOR UPDATE` (whitelist anti-inyección). */
export const LOCKABLE_TABLES = [
  'legal_subjects',
  'users',
  'carrier_companies',
  'carrier_company_members',
  'shipper_profiles',
  'vehicles',
  'trailers',
  'trips',
  'trip_assignments',
  'shipment_requests',
  'backhaul_bookings',
  'escrow_ledger',
  'escrow_movements',
  'carrier_balances',
  'balance_movements',
  'delivery_proofs',
  'outbox_events',
] as const;
export type LockableTable = (typeof LOCKABLE_TABLES)[number];

export interface TxContext {
  /** SQL nativo parametrizado (PostGIS, FOR UPDATE, proyecciones). */
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    parameters?: readonly unknown[],
  ): Promise<T[]>;

  /**
   * `SELECT ... FROM <table> WHERE <key> = ANY($1) ORDER BY <key> COLLATE "C" FOR UPDATE`.
   * Orden determinista = mismo orden de bloqueo en TODAS las fases (anti-deadlock).
   */
  lock(table: LockableTable, ids: readonly string[], keyColumn?: string): Promise<void>;

  setTenant(companyId: string): Promise<void>;
}

export interface ITransactionManager {
  runInTransaction<T>(work: (tx: TxContext) => Promise<T>, tenantId?: string): Promise<T>;
  /** Runner de la transacción activa (AsyncLocalStorage); `null` fuera de ella. */
  currentRunner(): SqlRunner | null;
  /** Contexto de la transacción activa; `null` fuera de ella. */
  currentContext(): TxContext | null;
}

export const TRANSACTION_MANAGER = Symbol('ITransactionManager');
