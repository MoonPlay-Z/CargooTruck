import { Inject, Injectable, Logger } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { QUEUE_NAMES } from '@shared/application/ports/ports';
import { BULLMQ_CONNECTION } from '@shared/infrastructure/messaging/bullmq.module';
import { DetectAnomaliesUseCase } from '../application/use-cases/detect-anomalies.use-case';
import {
  ANOMALY_SCAN_LOCK,
  ANOMALY_SCAN_LOCK_TTL_S,
  TELEMETRY_CONFIG,
  TelemetryConfig,
} from '../application/ports';

/**
 * Worker BullMQ cada 60 s (`repeat`). Un lock distribuido Redis (`SET NX`)
 * evita que N réplicas escaneen dos veces el mismo minuto.
 */
@Injectable()
export class AnomalyDetectorProcessor {
  private readonly logger = new Logger(AnomalyDetectorProcessor.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly connection: Redis,
    @Inject(TELEMETRY_CONFIG) private readonly config: TelemetryConfig,
    private readonly useCase: DetectAnomaliesUseCase,
  ) {}

  public start(): void {
    if (this.worker !== null) return;
    this.queue = new Queue(QUEUE_NAMES.ANOMALY_DETECTOR, { connection: this.connection });
    this.worker = new Worker(
      QUEUE_NAMES.ANOMALY_DETECTOR,
      async () => {
        const lock = await this.connection.set(
          ANOMALY_SCAN_LOCK,
          '1',
          'EX',
          ANOMALY_SCAN_LOCK_TTL_S,
          'NX',
        );
        if (lock !== 'OK') return; // otra réplica ya está escaneando
        try {
          const result = await this.useCase.execute();
          if (result.anomalies > 0) {
            this.logger.warn(
              `Anomalías: ${result.anomalies} en ${result.scanned} viajes (${result.types.join(', ')})`,
            );
          }
        } finally {
          await this.connection.del(ANOMALY_SCAN_LOCK);
        }
      },
      { connection: this.connection },
    );
    this.worker.on('failed', (_job, error) =>
      this.logger.error(`Escaneo de anomalías falló: ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.warn(`Worker anomalías: ${error.message}`));
    void this.queue.add('scan', {}, {
      repeat: { every: this.config.anomalyIntervalMs },
      removeOnComplete: 100,
      removeOnFail: 100,
    });
    this.logger.log(`Escaneo de anomalías cada ${this.config.anomalyIntervalMs} ms`);
  }

  public async stop(): Promise<void> {
    if (this.worker !== null) {
      await this.worker.close();
      this.worker = null;
    }
    if (this.queue !== null) {
      await this.queue.close();
      this.queue = null;
    }
  }
}
