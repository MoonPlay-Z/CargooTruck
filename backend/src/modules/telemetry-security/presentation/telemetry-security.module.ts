import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IngestTelemetryUseCase } from '../application/use-cases/ingest-telemetry.use-case';
import { ReportSecurityThreatUseCase } from '../application/use-cases/report-security-threat.use-case';
import { DetectAnomaliesUseCase } from '../application/use-cases/detect-anomalies.use-case';
import {
  ANOMALY_REPOSITORY,
  REALTIME_EMITTER,
  SECURITY_REPOSITORY,
  TELEMETRY_CONFIG,
  TELEMETRY_REPOSITORY,
  TelemetryConfig,
} from '../application/ports';
import { AnomalyDetectorProcessor } from '../infrastructure/anomaly-detector.processor';
import { MqttTelemetrySubscriber } from '../infrastructure/mqtt-telemetry.subscriber';
import { RealtimeEmitter } from '../infrastructure/realtime-emitter';
import { TelemetryGateway } from '../infrastructure/telemetry.gateway';
import {
  AnomalyRepository,
  SecurityRepository,
  TelemetryRepository,
} from '../infrastructure/telemetry-sql.repository';
import { SecurityThreatController, TelemetryIngestController } from './security-threat.controller';

@Module({
  controllers: [TelemetryIngestController, SecurityThreatController],
  providers: [
    IngestTelemetryUseCase,
    ReportSecurityThreatUseCase,
    DetectAnomaliesUseCase,
    TelemetryGateway,
    RealtimeEmitter,
    MqttTelemetrySubscriber,
    AnomalyDetectorProcessor,
    TelemetryRepository,
    SecurityRepository,
    AnomalyRepository,
    { provide: TELEMETRY_REPOSITORY, useExisting: TelemetryRepository },
    { provide: SECURITY_REPOSITORY, useExisting: SecurityRepository },
    { provide: ANOMALY_REPOSITORY, useExisting: AnomalyRepository },
    { provide: REALTIME_EMITTER, useExisting: RealtimeEmitter },
    {
      provide: TELEMETRY_CONFIG,
      useFactory: (_config: ConfigService): TelemetryConfig => ({
        defaultSamplingIntervalS: 30,
        highFrequencySamplingS: 3,
        heartbeatLostMinutes: 8,
        unjustifiedStopMinutes: 10,
        slowSpeedKmh: 3,
        routeDeviationExtraM: 2000,
        anomalyIntervalMs: 60_000,
        anomalyLookbackMinutes: 30,
        riskZoneRadiusM: 2000,
        corridorBlockRadiusM: 2000,
      }),
      inject: [ConfigService],
    },
  ],
  exports: [
    MqttTelemetrySubscriber,
    AnomalyDetectorProcessor,
    IngestTelemetryUseCase,
    ReportSecurityThreatUseCase,
    DetectAnomaliesUseCase,
  ],
})
export class TelemetrySecurityModule {}
