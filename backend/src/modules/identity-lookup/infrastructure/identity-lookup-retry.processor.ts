import { Inject, Injectable, Logger } from '@nestjs/common';
import { Worker } from 'bullmq';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { QUEUE_NAMES } from '@shared/application/ports/ports';
import { BULLMQ_CONNECTION } from '@shared/infrastructure/messaging/bullmq.module';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import { Cedula } from '@shared/domain';
import { IdentityLookupConfig, ILookupCache, INaturalPersonProvider } from '../application/ports';
import {
  IDENTITY_LOOKUP_CONFIG,
  LOOKUP_CACHE,
  NATURAL_PERSON_PROVIDER,
} from '../application/tokens';
import { buildFullName, normalizeProviderRif } from '../domain';

export interface IdentityRetryJob {
  readonly cedula: string;
}

/**
 * Worker de reintento. Se activa con `start()` desde `main.ts` y respeta la
 * MISMA guardia de cuota que el caso de uso de lookup.
 *
 * ⚠️ `legal_subjects.rif` es INMUTABLE: el reintento NUNCA lo corrige. Sólo
 * enriquece `users.full_name`, marca `identity_source` y, si el RIF oficial
 * difiere del que se derivó localmente, marca `DISCREPANCY_REVIEW` para KYC.
 */
@Injectable()
export class IdentityLookupRetryProcessor {
  private readonly logger = new Logger(IdentityLookupRetryProcessor.name);
  private worker: Worker<IdentityRetryJob> | null = null;

  constructor(
    @Inject(BULLMQ_CONNECTION) private readonly connection: Redis,
    @Inject(NATURAL_PERSON_PROVIDER) private readonly provider: INaturalPersonProvider,
    @Inject(LOOKUP_CACHE) private readonly cache: ILookupCache,
    @Inject(IDENTITY_LOOKUP_CONFIG) private readonly config: IdentityLookupConfig,
    @Inject(DATA_SOURCE) private readonly dataSource: DataSource,
  ) {}

  public start(): void {
    if (this.worker !== null) return;
    this.worker = new Worker<IdentityRetryJob>(
      QUEUE_NAMES.IDENTITY_LOOKUP_RETRY,
      async (job) => this.process(job.data.cedula),
      { connection: this.connection },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.warn(`Reintento ${job?.id ?? 'n/a'} falló: ${error.message}`),
    );
    this.worker.on('error', (error) => this.logger.warn(`Worker identidad: ${error.message}`));
    this.logger.log('Worker identity-lookup-retry iniciado');
  }

  public async stop(): Promise<void> {
    if (this.worker !== null) {
      await this.worker.close();
      this.worker = null;
    }
  }

  private hourKey(): string {
    return new Date().toISOString().slice(0, 13).replace(/[-T]/g, '');
  }

  private async process(rawCedula: string): Promise<void> {
    if (this.config.mode === 'off') return;
    const hourKey = this.hourKey();
    if (await this.cache.isCoolingDown(hourKey)) return;
    if (!(await this.cache.reserveQuota(hourKey, this.config.localQuotaPerHour))) {
      await this.cache.setCooldown(hourKey, 3600);
      return;
    }

    let cedula: Cedula;
    try {
      cedula = Cedula.create(rawCedula);
    } catch {
      return;
    }
    const result = await this.provider.fetchByCedula(cedula);
    if (result.kind !== 'FOUND') return; // NOT_FOUND / ERROR: no se martilla

    const person = result.person;
    const officialRif = normalizeProviderRif(person.rif, person.nacionalidad, cedula);
    const fullName = buildFullName({
      primerNombre: person.primerNombre,
      segundoNombre: person.segundoNombre,
      primerApellido: person.primerApellido,
      segundoApellido: person.segundoApellido,
    });

    const stored = (await this.dataSource.query(
      'SELECT rif FROM legal_subjects WHERE cedula = $1 LIMIT 1',
      [cedula.value],
    )) as Array<{ rif: string }>;
    const storedRif = stored[0]?.rif ?? null;
    const discrepancy = officialRif === null || officialRif.value !== storedRif;
    const newSource = discrepancy ? 'DISCREPANCY_REVIEW' : 'EXTERNALLY_VERIFIED';

    await this.dataSource.query(
      `UPDATE legal_subjects
          SET identity_source = $2, identity_verified_at = now()
        WHERE cedula = $1 AND identity_source IN ('PENDING','UNAVAILABLE')`,
      [cedula.value, newSource],
    );
    await this.dataSource.query(
      `UPDATE users
          SET full_name = COALESCE($2, full_name),
              identity_source = $3,
              identity_verified_at = now()
        WHERE cedula = $1 AND identity_source IN ('PENDING','UNAVAILABLE')`,
      [cedula.value, fullName, newSource],
    );
    this.logger.log(`Identidad ${cedula.value} → ${newSource}`);
  }
}
