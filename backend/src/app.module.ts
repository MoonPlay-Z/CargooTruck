import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configuration } from './config/configuration';
import { envValidationSchema } from './config/env.validation';
import { SharedModule } from '@shared/shared.module';
import { IamKycModule } from '@modules/iam-kyc/presentation/iam-kyc.module';
import { IdentityLookupModule } from '@modules/identity-lookup/presentation/identity-lookup.module';
import { TripsModule } from '@modules/trips/presentation/trips.module';
import { FleetDispatchModule } from '@modules/fleet-dispatch/presentation/fleet-dispatch.module';
import { BackhaulEngineModule } from '@modules/backhaul-engine/presentation/backhaul-engine.module';
import { BookingsEscrowModule } from '@modules/bookings-escrow/presentation/bookings-escrow.module';
import { TelemetrySecurityModule } from '@modules/telemetry-security/presentation/telemetry-security.module';
import { RifRegistryModule } from '@modules/rif-registry/presentation/rif-registry.module';
import { OperationsReadModelModule } from '@modules/operations-readmodel/presentation/operations-readmodel.module';
import { DriverNotificationsModule } from '@modules/driver-notifications/presentation/driver-notifications.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      load: [configuration],
      validate: envValidationSchema,
    }),
    SharedModule,
    IdentityLookupModule,
    TripsModule,
    FleetDispatchModule,
    BackhaulEngineModule,
    BookingsEscrowModule,
    TelemetrySecurityModule,
    RifRegistryModule,
    IamKycModule,
    OperationsReadModelModule,
    DriverNotificationsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
