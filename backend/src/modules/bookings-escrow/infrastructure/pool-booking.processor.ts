import { Inject, Injectable, Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { QUEUE_NAMES } from '@shared/application/ports/ports';
import { BULLMQ_CONNECTION } from '@shared/infrastructure/messaging/bullmq.module';
import { AdvancePoolBookingUseCase } from '../application/use-cases/advance-pool-booking.use-case';

export interface PoolBookingJob {
  readonly tripId: string;
}

/** Worker de la cola `pool-booking` (job `advance-pool-booking`). */
@Injectable()
export class PoolBookingProcessor {
  private readonly logger = new Logger(PoolBookingProcessor.name);
  private worker: Worker<PoolBookingJob> | null = null;

  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly connection: Redis,
    private readonly useCase: AdvancePoolBookingUseCase,
  ) {}

  public start(): void {
    if (this.worker !== null) return;
    this.worker = new Worker<PoolBookingJob>(
      QUEUE_NAMES.POOL_BOOKING,
      async (job) => this.useCase.execute({ tripId: job.data.tripId }),
      { connection: this.connection },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(`advance-pool-booking ${job?.data.tripId ?? 'n/a'}: ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.warn(`Worker pool-booking: ${error.message}`));
    this.logger.log('Worker advance-pool-booking iniciado');
  }

  public async stop(): Promise<void> {
    if (this.worker !== null) {
      await this.worker.close();
      this.worker = null;
    }
  }
}
