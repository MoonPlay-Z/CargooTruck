import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect, MqttClient } from 'mqtt';
import { GeoPoint } from '@shared/domain';
import { IngestTelemetryUseCase } from '../application/use-cases/ingest-telemetry.use-case';
import {
  TELEMETRY_CONFIG,
  TelemetryConfig,
} from '../application/ports';
import { TelemetryReading } from '../domain';

interface RawTelemetry {
  vehicleId?: unknown;
  tripId?: unknown;
  driverId?: unknown;
  lat?: unknown;
  lng?: unknown;
  speedKmh?: unknown;
  heading?: unknown;
  batteryPct?: unknown;
  timestamp?: unknown;
  isHidden?: unknown;
  samplingIntervalS?: unknown;
}

/**
 * Suscriptor MQTT (`telemetry/+`). Sólo se conecta si `MQTT_ENABLED=true`;
 * en desarrollo el adaptador Null* evita depender del broker.
 */
@Injectable()
export class MqttTelemetrySubscriber {
  private readonly logger = new Logger(MqttTelemetrySubscriber.name);
  private client: MqttClient | null = null;

  constructor(
    private readonly config: ConfigService,
    @Inject(TELEMETRY_CONFIG) private readonly settings: TelemetryConfig,
    private readonly ingest: IngestTelemetryUseCase,
  ) {}

  public start(): void {
    if (this.config.get<boolean>('mqtt.enabled') !== true) {
      this.logger.log('MQTT desactivado (Null*) — ingesta disponible por WS/REST');
      return;
    }
    const url = this.config.get<string>('mqtt.url') ?? 'mqtt://localhost:1883';
    this.client = connect(url, {
      username: this.config.get<string>('mqtt.username') || undefined,
      password: this.config.get<string>('mqtt.password') || undefined,
    });
    this.client.on('connect', () => {
      this.client?.subscribe('telemetry/+', (error) => {
        if (error) this.logger.warn(`Suscripción MQTT falló: ${error.message}`);
      });
      this.logger.log(`Suscrito a telemetry/+ en ${url}`);
    });
    this.client.on('message', (_topic, buffer) => {
      void this.handleMessage(buffer.toString());
    });
    this.client.on('error', (error) => this.logger.warn(`MQTT: ${error.message}`));
  }

  private async handleMessage(raw: string): Promise<void> {
    try {
      const p = JSON.parse(raw) as RawTelemetry;
      if (
        typeof p.vehicleId !== 'string' ||
        typeof p.tripId !== 'string' ||
        typeof p.driverId !== 'string' ||
        typeof p.lat !== 'number' ||
        typeof p.lng !== 'number' ||
        typeof p.speedKmh !== 'number' ||
        typeof p.timestamp !== 'string'
      ) {
        return;
      }
      const reading: TelemetryReading = {
        vehiclePlate: p.vehicleId,
        tripId: p.tripId,
        driverId: p.driverId,
        point: new GeoPoint(p.lat, p.lng),
        speedKmh: p.speedKmh,
        heading: typeof p.heading === 'number' ? p.heading : null,
        batteryPct: typeof p.batteryPct === 'number' ? p.batteryPct : null,
        deviceTimestamp: new Date(p.timestamp),
        samplingIntervalS:
          typeof p.samplingIntervalS === 'number'
            ? p.samplingIntervalS
            : this.settings.defaultSamplingIntervalS,
        isHidden: p.isHidden === true,
      };
      await this.ingest.execute(reading);
    } catch (error) {
      this.logger.warn(`Telemetría MQTT inválida: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  public async stop(): Promise<void> {
    if (this.client !== null) {
      await new Promise<void>((resolve) => this.client?.end(false, {}, () => resolve()));
      this.client = null;
    }
  }
}
