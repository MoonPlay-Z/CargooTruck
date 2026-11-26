import { Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { configuration } from '@config/configuration';

export const BULLMQ_CONNECTION = Symbol('BullMQConnection');

/** Conexión compartida para Queue/Worker. `maxRetriesPerRequest: null` es obligatorio en Workers. */
export function createRedisConnection(): Redis {
  const redis = configuration().redis;
  const client = new Redis({
    host: redis.host,
    port: redis.port,
    password: redis.password,
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
  });
  // Handler explícito: sin él un 'error' de ioredis no manejado derriba el proceso.
  client.on('error', (error: Error) => {
    new Logger('BullMQConnection').warn(`Redis no disponible: ${error.message}`);
  });
  return client;
}
