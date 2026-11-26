import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import { CLOCK, IClock } from '@shared/application/ports/ports';
import {
  IRealtimeEmitter,
  ITelemetryRepository,
  REALTIME_EMITTER,
  TELEMETRY_CONFIG,
  TELEMETRY_REPOSITORY,
  TelemetryConfig,
} from '../ports';
import { DriverNotAssignedError, TelemetryReading } from '../../domain';

export type IngestTelemetryInput = TelemetryReading;

/**
 * Ingesta GPS. Valida que `driverId` corresponda a la asignación ACTIVA en
 * `trip_assignments`, actualiza `vehicles.current_location` / `last_heartbeat_at`,
 * persiste el histórico particionado y emite a salas WS aisladas por permisos.
 *
 * MODO SILENCIOSO (`isHidden`): NUNCA emite a `trip:{tripId}` (app del chofer);
 * sólo telemetría oculta de alta frecuencia a `control-tower`.
 */
@Injectable()
export class IngestTelemetryUseCase implements UseCase<IngestTelemetryInput, void> {
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(TELEMETRY_REPOSITORY) private readonly repository: ITelemetryRepository,
    @Inject(REALTIME_EMITTER) private readonly realtime: IRealtimeEmitter,
    @Inject(TELEMETRY_CONFIG) private readonly config: TelemetryConfig,
  ) {}

  public async execute(reading: TelemetryReading): Promise<void> {
    return this.transactions.runInTransaction(async (tx) => {
      const assigned = await this.repository.assertActiveAssignment(
        tx,
        reading.tripId,
        reading.vehiclePlate,
        reading.driverId,
      );
      if (!assigned) throw new DriverNotAssignedError();

      const now = this.clock.now();
      await this.repository.updateVehicleHeartbeat(
        tx,
        reading.vehiclePlate,
        reading.point.toWkt(),
        reading.deviceTimestamp,
      );
      await this.repository.insertLog(tx, reading, now);
      const companyRif = await this.repository.findCompanyRif(tx, reading.vehiclePlate);

      const payload: Readonly<Record<string, unknown>> = {
        vehiclePlate: reading.vehiclePlate,
        tripId: reading.tripId,
        lat: reading.point.latitude,
        lng: reading.point.longitude,
        speedKmh: reading.speedKmh,
        heading: reading.heading,
        batteryPct: reading.batteryPct,
        timestamp: reading.deviceTimestamp.toISOString(),
        samplingIntervalS: reading.samplingIntervalS || this.config.defaultSamplingIntervalS,
      };

      if (reading.isHidden) {
        // Telemetría OCULTA: exclusivamente Torre de Control.
        await this.realtime.emitToControlTower('telemetry.hidden', {
          ...payload,
          hidden: true,
        });
        return;
      }

      await this.realtime.emitToTrip(reading.tripId, 'telemetry.position', payload);
      if (companyRif !== null) {
        await this.realtime.emitToCompany(companyRif, 'telemetry.position', payload);
      }
      await this.realtime.emitToControlTower('telemetry.position', payload);
    });
  }
}
