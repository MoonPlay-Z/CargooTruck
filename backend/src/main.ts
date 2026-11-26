import 'reflect-metadata';
import { ValidationPipe, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from '@shared/presentation/filters/global-exception-filter';
import { OutboxRelayProcessor } from '@shared/infrastructure/persistence/outbox/outbox-relay.processor';
import { IdentityLookupRetryProcessor } from '@modules/identity-lookup/infrastructure/identity-lookup-retry.processor';
import { GenerateBackhaulSlotProcessor } from '@modules/backhaul-engine/infrastructure/generate-backhaul-slot.processor';
import { MatchBackhaulsProcessor } from '@modules/backhaul-engine/infrastructure/match-backhauls.processor';
import { PoolBookingProcessor } from '@modules/bookings-escrow/infrastructure/pool-booking.processor';
import { MqttTelemetrySubscriber } from '@modules/telemetry-security/infrastructure/mqtt-telemetry.subscriber';
import { AnomalyDetectorProcessor } from '@modules/telemetry-security/infrastructure/anomaly-detector.processor';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableCors();
  app.useWebSocketAdapter(new IoAdapter(app));

  const identityEnabled =
    Boolean(process.env.CEDULA_API_APP_ID) &&
    Boolean(process.env.CEDULA_API_TOKEN) &&
    (process.env.CEDULA_API_MODE ?? 'optional') !== 'off';

  if (process.env.OUTBOX_RELAY_ENABLED === 'true' || identityEnabled) {
    app.get(OutboxRelayProcessor).start();
    app.get(GenerateBackhaulSlotProcessor).start();
    app.get(MatchBackhaulsProcessor).start();
    app.get(PoolBookingProcessor).start();
    app.get(AnomalyDetectorProcessor).start();
    app.get(MqttTelemetrySubscriber).start();
  }
  if (identityEnabled) {
    app.get(IdentityLookupRetryProcessor).start();
  }

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  new Logger('Bootstrap').log(`Sin Retorno Vacío escuchando en :${port}`);
}

void bootstrap();
