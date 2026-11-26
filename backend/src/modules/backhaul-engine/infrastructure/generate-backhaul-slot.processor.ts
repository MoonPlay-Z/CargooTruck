import { Inject, Injectable, Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { QUEUE_NAMES } from '@shared/application/ports/ports';
import { BULLMQ_CONNECTION } from '@shared/infrastructure/messaging/bullmq.module';
import { GenerateBackhaulSlotUseCase } from '../application/use-cases/generate-backhaul-slot.use-case';

export interface GenerateBackhaulSlotJob {
  readonly tripId: string;
}

/** Procesador BullMQ de la cola `backhaul-radar` (job `generate-backhaul-slot`). */
@Injectable()
export class GenerateBackhaulSlotProcessor {
  private readonly logger = new Logger(GenerateBackhaulSlotProcessor.name);
  private worker: Worker<GenerateBackhaulSlotJob> | null = null;

  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly connection: Redis,
    private readonly useCase: GenerateBackhaulSlotUseCase,
  ) {}

  public start(): void {
    if (this.worker !== null) return;
    this.worker = new Worker<GenerateBackhaulSlotJob>(
      QUEUE_NAMES.BACKHAUL_RADAR,
      async (job) => this.useCase.execute({ tripId: job.data.tripId }),
      { connection: this.connection },
    );
    this.worker.on('completed', (job) =>
      this.logger.debug(`BACKHAUL generado para ${job.data.tripId}`),
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(`generate-backhaul-slot ${job?.data.tripId ?? 'n/a'}: ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.warn(`Worker backhaul: ${error.message}`));
    this.logger.log('Worker generate-backhaul-slot iniciado');
  }

  public async stop(): Promise<void> {
    if (this.worker !== null) {
      await this.worker.close();
      this.worker = null;
    }
  }
}
