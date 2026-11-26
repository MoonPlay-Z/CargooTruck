import { Inject, Injectable, Logger } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import {
  BACKHAUL_JOB,
  DomainEventJob,
  IOutboxStore,
  MATCH_JOB,
  OUTBOX_STORE,
  QUEUE_NAMES,
  ROUTED_EVENTS,
  safeJobId,
} from '@shared/application/ports/ports';
import { BULLMQ_CONNECTION } from '../../messaging/bullmq.module';

/**
 * Relay del Outbox transaccional → BullMQ.
 * Los clientes BullMQ se crean de forma LAZY: la API puede arrancar sin Redis
 * cuando `OUTBOX_RELAY_ENABLED=false` (Fase 0/1).
 * `drainOnce()` es invocable desde tests; `start()` lo programa cada 2 s.
 */
@Injectable()
export class OutboxRelayProcessor {
  private readonly logger = new Logger(OutboxRelayProcessor.name);
  private queue: Queue<DomainEventJob> | null = null;
  private worker: Worker<DomainEventJob> | null = null;
  private retryQueue: Queue<{ cedula: string }> | null = null;
  private backhaulQueue: Queue<{ tripId: string }> | null = null;
  private matchingQueue: Queue<Record<string, string>> | null = null;
  private poolQueue: Queue<{ tripId: string }> | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(OUTBOX_STORE) private readonly store: IOutboxStore,
    @Inject(BULLMQ_CONNECTION) private readonly connection: Redis,
  ) {}

  private ensureClients(): { queue: Queue<DomainEventJob>; worker: Worker<DomainEventJob> } {
    if (this.queue !== null && this.worker !== null) {
      return { queue: this.queue, worker: this.worker };
    }
    const queue = new Queue<DomainEventJob>(QUEUE_NAMES.DOMAIN_EVENTS, {
      connection: this.connection,
    });
    const retryQueue = new Queue<{ cedula: string }>(QUEUE_NAMES.IDENTITY_LOOKUP_RETRY, {
      connection: this.connection,
    });
    const backhaulQueue = new Queue<{ tripId: string }>(QUEUE_NAMES.BACKHAUL_RADAR, {
      connection: this.connection,
    });
    const matchingQueue = new Queue<Record<string, string>>(QUEUE_NAMES.MATCHING, {
      connection: this.connection,
    });
    const poolQueue = new Queue<{ tripId: string }>(QUEUE_NAMES.POOL_BOOKING, {
      connection: this.connection,
    });
    const worker = new Worker<DomainEventJob>(
      QUEUE_NAMES.DOMAIN_EVENTS,
      async (job) => {
        // Enrutado: la verificación de identidad diferida se reintenta con backoff.
        if (job.data.eventName === ROUTED_EVENTS.IDENTITY_LOOKUP_DEFERRED) {
          const cedula = job.data.event['cedula'];
          if (typeof cedula === 'string') {
            await retryQueue.add(
              'identity-retry',
              { cedula },
              {
                jobId: safeJobId('identity', cedula),
                attempts: 5,
                backoff: { type: 'exponential', delay: 60_000 },
                removeOnComplete: 1000,
                removeOnFail: 5000,
              },
            );
          }
        }
        // ONE_WAY creado → job 'generate-backhaul-slot' en 'backhaul-radar'.
        if (job.data.eventName === ROUTED_EVENTS.GENERATE_BACKHAUL_SLOT) {
          const tripId = job.data.event['tripId'];
          if (typeof tripId === 'string') {
            await backhaulQueue.add(
              BACKHAUL_JOB.GENERATE_BACKHAUL_SLOT,
              { tripId },
              {
                jobId: safeJobId('bh', tripId),
                attempts: 3,
                backoff: { type: 'exponential', delay: 5_000 },
                removeOnComplete: 1000,
                removeOnFail: 5000,
              },
            );
          }
        }
        // Nueva carga publicada → matching para esa solicitud.
        if (job.data.eventName === ROUTED_EVENTS.SHIPMENT_REQUEST_PUBLISHED) {
          const shipmentRequestId = job.data.event['shipmentRequestId'];
          if (typeof shipmentRequestId === 'string') {
            await matchingQueue.add(
              MATCH_JOB.FIND_COMPATIBLE_BACKHAULS,
              { shipmentRequestId },
              { jobId: safeJobId('sr', shipmentRequestId), removeOnComplete: 1000 },
            );
          }
        }
        // Nuevo BACKHAUL → matching contra todas las cargas OPEN.
        if (job.data.eventName === ROUTED_EVENTS.BACKHAUL_SLOT_CREATED) {
          const backhaulTripId = job.data.event['backhaulTripId'];
          if (typeof backhaulTripId === 'string') {
            await matchingQueue.add(
              MATCH_JOB.FIND_COMPATIBLE_BACKHAULS,
              { backhaulTripId },
              { jobId: safeJobId('bh', backhaulTripId), removeOnComplete: 1000 },
            );
          }
        }
        // Relevo/asignación de flota → confirmar reserva FLEET_POOL pendiente.
        if (job.data.eventName === ROUTED_EVENTS.FLEET_UNIT_ASSIGNED) {
          const tripId = job.data.event['tripId'];
          if (typeof tripId === 'string') {
            await poolQueue.add(
              MATCH_JOB.ADVANCE_POOL_BOOKING,
              { tripId },
              { jobId: safeJobId('pool', tripId), removeOnComplete: 1000 },
            );
          }
        }
        // Fases 4–5 registrarán aquí el resto de handlers (FCM, WS, seguridad).
        this.logger.debug(`Evento ${job.data.eventName} relevado (job ${job.id ?? 'n/a'})`);
      },
      { connection: this.connection },
    );
    worker.on('failed', (job, error) => {
      this.logger.error(`Job ${job?.id ?? 'n/a'} falló: ${error.message}`);
    });
    worker.on('error', (error) => this.logger.warn(`Worker outbox: ${error.message}`));
    queue.on('error', (error) => this.logger.warn(`Queue outbox: ${error.message}`));
    retryQueue.on('error', (error) => this.logger.warn(`Queue identity-retry: ${error.message}`));
    backhaulQueue.on('error', (error) => this.logger.warn(`Queue backhaul-radar: ${error.message}`));
    matchingQueue.on('error', (error) => this.logger.warn(`Queue matching: ${error.message}`));
    poolQueue.on('error', (error) => this.logger.warn(`Queue pool-booking: ${error.message}`));
    this.queue = queue;
    this.worker = worker;
    this.retryQueue = retryQueue;
    this.backhaulQueue = backhaulQueue;
    this.matchingQueue = matchingQueue;
    this.poolQueue = poolQueue;
    return { queue, worker };
  }

  public async drainOnce(): Promise<number> {
    const { queue } = this.ensureClients();
    const pending = await this.store.claimPending(100);
    let published = 0;
    for (const record of pending) {
      try {
        const data: DomainEventJob = {
          event: record.payload,
          eventName: record.eventName,
          tenantId: record.tenantId,
        };
        await queue.add(record.eventName, data, {
          jobId: record.id, // idempotencia: un evento = un job
          removeOnComplete: 1000,
          removeOnFail: 5000,
        });
        await this.store.markPublished([record.id]);
        published += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await this.store.markFailed(record.id, message);
        this.logger.warn(`No se pudo publicar ${record.id}: ${message}`);
      }
    }
    return published;
  }

  public start(intervalMs = 2_000): void {
    if (this.timer !== null) return;
    this.ensureClients();
    this.timer = setInterval(() => {
      void this.drainOnce().catch((error: unknown) => {
        this.logger.error(`Relay outbox: ${error instanceof Error ? error.message : String(error)}`);
      });
    }, intervalMs);
    this.timer.unref();
    this.logger.log(`Outbox relay iniciado (cada ${intervalMs} ms)`);
  }

  public async stop(): Promise<void> {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.worker !== null) {
      await this.worker.close();
      this.worker = null;
    }
    if (this.queue !== null) {
      await this.queue.close();
      this.queue = null;
    }
    if (this.retryQueue !== null) {
      await this.retryQueue.close();
      this.retryQueue = null;
    }
    if (this.backhaulQueue !== null) {
      await this.backhaulQueue.close();
      this.backhaulQueue = null;
    }
    if (this.matchingQueue !== null) {
      await this.matchingQueue.close();
      this.matchingQueue = null;
    }
    if (this.poolQueue !== null) {
      await this.poolQueue.close();
      this.poolQueue = null;
    }
  }
}
