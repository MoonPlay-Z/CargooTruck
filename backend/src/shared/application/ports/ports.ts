import { DomainEvent } from '../../domain/domain-event';
import { CheckDigitFn } from '../../domain/value-objects/identity';

/* ── Reloj e IDs ─────────────────────────────────────────────────────────────── */
export interface IClock {
  now(): Date;
}
export const CLOCK = Symbol('IClock');

export interface IIdGenerator {
  newId(): string;
}
export const ID_GENERATOR = Symbol('IIdGenerator');

/* ── Hash de contraseñas ─────────────────────────────────────────────────────── */
export interface IPasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, stored: string): Promise<boolean>;
}
export const PASSWORD_HASHER = Symbol('IPasswordHasher');

/* ── Eventos de dominio (Outbox) ─────────────────────────────────────────────── */
export const DOMAIN_EVENT_BUS = Symbol('DomainEventBus');

/** Contrato de lectura del Outbox para el relay (infrastructure). */
export interface OutboxRecord {
  readonly id: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly eventName: string;
  readonly payload: Record<string, unknown>;
  readonly tenantId: string | null;
  readonly occurredAt: Date;
}

export interface IOutboxStore {
  claimPending(limit: number): Promise<readonly OutboxRecord[]>;
  markPublished(ids: readonly string[]): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
}
export const OUTBOX_STORE = Symbol('IOutboxStore');

/* ── Dígito verificador del RIF ──────────────────────────────────────────────── */
export interface IRifCheckDigitCalculator {
  readonly compute: CheckDigitFn;
}
export const RIF_CHECK_DIGIT = Symbol('IRifCheckDigitCalculator');

/* ── Notificaciones (FCM / WS) ───────────────────────────────────────────────── */
export interface INotificationPort {
  sendToUser(userId: string, title: string, body: string, data?: Readonly<Record<string, string>>): Promise<void>;
  sendToCompanyRoles(
    companyId: string,
    roles: readonly string[],
    title: string,
    body: string,
  ): Promise<void>;
  emitToRoom(room: string, event: string, payload: Readonly<Record<string, unknown>>): Promise<void>;
}
export const NOTIFICATION_PORT = Symbol('INotificationPort');

/* ── Obj storage (S3) ────────────────────────────────────────────────────────── */
export interface IObjectStoragePort {
  /** Bucket lógico donde se persisten los documentos de cumplimiento. */
  readonly bucket: string;
  presignUpload(key: string, contentType: string): Promise<string>;
  publicUrl(key: string): string;
}
export const OBJECT_STORAGE_PORT = Symbol('IObjectStoragePort');

/* ── MQTT ────────────────────────────────────────────────────────────────────── */
export interface IMqttPort {
  publish(topic: string, payload: Readonly<Record<string, unknown>>): Promise<void>;
}
export const MQTT_PORT = Symbol('IMqttPort');

/* ── Colas BullMQ ────────────────────────────────────────────────────────────── */
export const QUEUE_NAMES = {
  DOMAIN_EVENTS: 'domain-events',
  BACKHAUL_RADAR: 'backhaul-radar',
  MATCHING: 'backhaul-matching',
  ANOMALY_DETECTOR: 'anomaly-detector',
  IDENTITY_LOOKUP_RETRY: 'identity-lookup-retry',
  POOL_BOOKING: 'pool-booking',
} as const;

/** Eventos de dominio que el relay del Outbox enruta a colas específicas. */
export const ROUTED_EVENTS = {
  IDENTITY_LOOKUP_DEFERRED: 'IdentityLookupDeferred',
  GENERATE_BACKHAUL_SLOT: 'GenerateBackhaulSlotRequested',
  SHIPMENT_REQUEST_PUBLISHED: 'ShipmentRequestPublished',
  BACKHAUL_SLOT_CREATED: 'BackhaulSlotCreated',
  FLEET_UNIT_ASSIGNED: 'FleetUnitAssigned',
} as const;

/** Nombres de job de la cola `backhaul-radar`. */
export const BACKHAUL_JOB = {
  GENERATE_BACKHAUL_SLOT: 'generate-backhaul-slot',
} as const;

/** Nombres de job de la cola `backhaul-matching`. */
export const MATCH_JOB = {
  FIND_COMPATIBLE_BACKHAULS: 'find-compatible-backhauls',
  ADVANCE_POOL_BOOKING: 'advance-pool-booking',
} as const;

/**
 * BullMQ prohíbe `:` en `jobId`. Normaliza cualquier identificador compuesto
 * a un valor seguro y determinista (idempotencia de encolado).
 */
export function safeJobId(prefix: string, value: string): string {
  return `${prefix}-${value}`.replace(/[^A-Za-z0-9_-]/g, '-');
}

/** Firma común de los jobs encolados por los casos de uso. */
export interface DomainEventJob {
  readonly event: Readonly<Record<string, unknown>>;
  readonly eventName: string;
  readonly tenantId: string | null;
}
export function toDomainEventJob(event: DomainEvent, tenantId: string | null): DomainEventJob {
  return { event: event.toJSON(), eventName: event.eventName, tenantId };
}
