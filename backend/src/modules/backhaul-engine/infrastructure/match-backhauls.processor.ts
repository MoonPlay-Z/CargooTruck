import { Inject, Injectable, Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { QUEUE_NAMES } from '@shared/application/ports/ports';
import { BULLMQ_CONNECTION } from '@shared/infrastructure/messaging/bullmq.module';
import { FindCompatibleBackhaulsUseCase } from '../application/use-cases/find-compatible-backhauls.use-case';

export interface FindMatchesJob {
  readonly shipmentRequestId?: string;
  readonly backhaulTripId?: string;
}

/** Worker BullMQ de la cola `backhaul-matching` (job `find-compatible-backhauls`). */
@Injectable()
export class MatchBackhaulsProcessor {
  private readonly logger = new Logger(MatchBackhaulsProcessor.name);
  private worker: Worker<FindMatchesJob> | null = null;

  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly connection: Redis,
    private readonly useCase: FindCompatibleBackhaulsUseCase,
  ) {}

  public start(): void {
    if (this.worker !== null) return;
    this.worker = new Worker<FindMatchesJob>(
      QUEUE_NAMES.MATCHING,
      async (job) => {
        const matches = await this.useCase.execute({
          shipmentRequestId: job.data.shipmentRequestId,
          backhaulTripId: job.data.backhaulTripId,
        });
        this.logger.debug(`Matching: ${matches.length} candidatos para job ${job.id ?? 'n/a'}`);
      },
      { connection: this.connection },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(`find-compatible-backhauls ${job?.id ?? 'n/a'}: ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.warn(`Worker matching: ${error.message}`));
    this.logger.log('Worker find-compatible-backhauls iniciado');
  }

  public async stop(): Promise<void> {
    if (this.worker !== null) {
      await this.worker.close();
      this.worker = null;
    }
  }
}
