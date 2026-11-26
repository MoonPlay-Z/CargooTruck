import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  ID_GENERATOR,
  MQTT_PORT,
  NOTIFICATION_PORT,
  OBJECT_STORAGE_PORT,
  OUTBOX_STORE,
  PASSWORD_HASHER,
  RIF_CHECK_DIGIT,
} from '@shared/application/ports/ports';
import {
  ROUTE_GEOMETRY_PROVIDER,
} from '@shared/application/ports/route-geometry-provider.interface';
import { TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import {
  CryptoIdGenerator,
  NullMqttPort,
  NullNotificationPort,
  NullObjectStoragePort,
  ScryptPasswordHasher,
  SystemClock,
} from './infrastructure/messaging/adapters';
import { BULLMQ_CONNECTION, createRedisConnection } from './infrastructure/messaging/bullmq.module';
import { SeniatRifCheckDigitCalculator } from './infrastructure/messaging/rif-check-digit';
import { createDataSource, DATA_SOURCE } from './infrastructure/persistence/data-source';
import { OutboxDomainEventBus } from './infrastructure/persistence/outbox/outbox-domain-event-bus';
import { OutboxRelayProcessor } from './infrastructure/persistence/outbox/outbox-relay.processor';
import { OutboxStore } from './infrastructure/persistence/outbox/outbox-store';
import { PostGisRouteGeometryProvider } from './infrastructure/persistence/postgis-helper';
import { TransactionManager } from './infrastructure/persistence/transaction-manager';

const exportedTokens = [
  DATA_SOURCE,
  BULLMQ_CONNECTION,
  TRANSACTION_MANAGER,
  DOMAIN_EVENT_BUS,
  OUTBOX_STORE,
  ROUTE_GEOMETRY_PROVIDER,
  CLOCK,
  ID_GENERATOR,
  PASSWORD_HASHER,
  RIF_CHECK_DIGIT,
  NOTIFICATION_PORT,
  OBJECT_STORAGE_PORT,
  MQTT_PORT,
];

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: DATA_SOURCE,
      useFactory: async () => {
        const dataSource = createDataSource();
        await dataSource.initialize();
        return dataSource;
      },
    },
    { provide: BULLMQ_CONNECTION, useFactory: () => createRedisConnection() },
    { provide: TRANSACTION_MANAGER, useClass: TransactionManager },
    { provide: DOMAIN_EVENT_BUS, useClass: OutboxDomainEventBus },
    { provide: OUTBOX_STORE, useClass: OutboxStore },
    { provide: ROUTE_GEOMETRY_PROVIDER, useClass: PostGisRouteGeometryProvider },
    { provide: CLOCK, useClass: SystemClock },
    { provide: ID_GENERATOR, useClass: CryptoIdGenerator },
    { provide: PASSWORD_HASHER, useClass: ScryptPasswordHasher },
    { provide: RIF_CHECK_DIGIT, useClass: SeniatRifCheckDigitCalculator },
    { provide: NOTIFICATION_PORT, useClass: NullNotificationPort },
    { provide: OBJECT_STORAGE_PORT, useClass: NullObjectStoragePort },
    { provide: MQTT_PORT, useClass: NullMqttPort },
    OutboxRelayProcessor,
    JwtAuthGuard,
  ],
  exports: [...exportedTokens, OutboxRelayProcessor, JwtAuthGuard],
})
export class SharedModule {}
