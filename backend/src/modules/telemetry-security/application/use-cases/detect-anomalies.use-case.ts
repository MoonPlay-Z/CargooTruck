import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  IClock,
  ID_GENERATOR,
  IIdGenerator,
} from '@shared/application/ports/ports';
import { DomainEvent, DomainEventBus } from '@shared/domain';
import {
  IAnomalyRepository,
  IRealtimeEmitter,
  ANOMALY_REPOSITORY,
  REALTIME_EMITTER,
  TELEMETRY_CONFIG,
  TelemetryConfig,
} from '../ports';
import { AutoAnomalyDetectedEvent, detectAnomalies } from '../../domain';

export interface DetectAnomaliesResult {
  readonly scanned: number;
  readonly anomalies: number;
  readonly types: readonly string[];
}

/**
 * Escanea viajes IN_TRANSIT y dispara AUTO_ANOMALY_DETECTED para:
 * a) desvío de ruta (ST_Distance > max_detour_km*1000 + 2000),
 * b) parada no justificada (< 3 km/h sostenida, sin pausa, fuera de geocerca),
 * c) heartbeat perdido (> 8 min).
 * Idempotente: no repite una anomalía sin resolver en los últimos 10 min.
 */
@Injectable()
export class DetectAnomaliesUseCase implements UseCase<void, DetectAnomaliesResult> {
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(ANOMALY_REPOSITORY) private readonly repository: IAnomalyRepository,
    @Inject(REALTIME_EMITTER) private readonly realtime: IRealtimeEmitter,
    @Inject(TELEMETRY_CONFIG) private readonly config: TelemetryConfig,
  ) {}

  public async execute(): Promise<DetectAnomaliesResult> {
    const now = this.clock.now();
    const since = new Date(now.getTime() - 10 * 60_000);

    return this.transactions.runInTransaction(async (tx) => {
      const rows = await this.repository.listInTransitUnits(
        tx,
        this.config.anomalyLookbackMinutes,
        this.config.slowSpeedKmh,
      );
      const domainEvents: DomainEvent[] = [];
      const types: string[] = [];

      for (const row of rows) {
        const detected = detectAnomalies(row, this.config, now);
        for (const anomaly of detected) {
          if (await this.repository.hasUnresolved(tx, row.tripId, anomaly.type, since)) {
            continue;
          }
          await this.repository.insert(tx, {
            id: this.ids.newId(),
            tripId: row.tripId,
            vehiclePlate: row.vehiclePlate,
            anomalyType: anomaly.type,
            detectedAt: now,
            locationWkt: row.currentLocationWkt,
            distanceFromCorridorM: anomaly.distanceFromCorridorM,
            heartbeatLagS: anomaly.heartbeatLagS,
            speedKmh: anomaly.speedKmh,
          });
          domainEvents.push(
            new AutoAnomalyDetectedEvent(
              row.tripId,
              row.vehiclePlate,
              anomaly.type,
              anomaly.detail,
            ),
          );
          types.push(anomaly.type);
          await this.realtime.emitToControlTower('anomaly.detected', {
            tripId: row.tripId,
            vehiclePlate: row.vehiclePlate,
            anomalyType: anomaly.type,
            detail: anomaly.detail,
          });
          await this.realtime.emitToCompany(row.companyRif, 'anomaly.detected', {
            tripId: row.tripId,
            anomalyType: anomaly.type,
          });
        }
      }

      if (domainEvents.length > 0) {
        await this.events.publish(domainEvents, null);
      }
      return { scanned: rows.length, anomalies: domainEvents.length, types };
    });
  }
}
