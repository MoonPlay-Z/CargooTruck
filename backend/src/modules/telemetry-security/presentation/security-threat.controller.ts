import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentActor } from '@shared/presentation/decorators/current-actor.decorator';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { ActorContext } from '@shared/application/actor-context';
import { GeoPoint } from '@shared/domain';
import {
  IngestTelemetryDto,
  ReportSecurityThreatDto,
} from '../application/dto';
import { IngestTelemetryUseCase } from '../application/use-cases/ingest-telemetry.use-case';
import { ReportSecurityThreatUseCase } from '../application/use-cases/report-security-threat.use-case';
import {
  TELEMETRY_CONFIG,
  TelemetryConfig,
} from '../application/ports';
import { Inject } from '@nestjs/common';
import { TelemetryReading } from '../domain';

@Controller('telemetry')
@UseGuards(JwtAuthGuard)
export class TelemetryIngestController {
  constructor(
    private readonly ingest: IngestTelemetryUseCase,
    @Inject(TELEMETRY_CONFIG) private readonly config: TelemetryConfig,
  ) {}

  @Post()
  public async receive(@Body() dto: IngestTelemetryDto): Promise<Record<string, string>> {
    const reading: TelemetryReading = {
      vehiclePlate: dto.vehicleId,
      tripId: dto.tripId,
      driverId: dto.driverId,
      point: new GeoPoint(dto.lat, dto.lng),
      speedKmh: dto.speedKmh,
      heading: dto.heading ?? null,
      batteryPct: dto.batteryPct ?? null,
      deviceTimestamp: new Date(dto.timestamp),
      samplingIntervalS: dto.samplingIntervalS ?? this.config.defaultSamplingIntervalS,
      isHidden: dto.isHidden === true,
    };
    await this.ingest.execute(reading);
    return { status: 'ok' };
  }
}

@Controller('security')
@UseGuards(JwtAuthGuard)
export class SecurityThreatController {
  constructor(private readonly report: ReportSecurityThreatUseCase) {}

  @Post('threats')
  public async threat(
    @Body() dto: ReportSecurityThreatDto,
    @CurrentActor() actor: ActorContext,
  ): Promise<unknown> {
    const result = await this.report.execute({ tripId: dto.tripId, dto, actor });
    // MODO SILENCIOSO: HTTP 200 neutro, sin banners ni datos hacia la app del chofer.
    if (dto.silentMode === true) {
      return { status: 'ok' };
    }
    return result;
  }
}
