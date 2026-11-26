import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { createDataSource } from '@shared/infrastructure/persistence/data-source';

export interface TestDatabase {
  readonly container: StartedTestContainer;
  readonly dataSource: DataSource;
}

const MIGRATIONS_DIR = join(
  process.cwd(),
  'src/shared/infrastructure/persistence/migrations',
);

/** Aplica las mismas migraciones SQL que `npm run migration:run`. */
export async function applyMigrations(dataSource: DataSource): Promise<void> {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => /^\d+[a-z]?_.*\.sql$/i.test(name))
    .sort();
  for (const file of files) {
    await dataSource.query(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
  }
}

/** PostGIS + Redis reales. En Fase 0/1 sólo se usa PostGIS. */
export async function startTestDatabase(): Promise<TestDatabase> {
  const container = await new GenericContainer('postgis/postgis:16-3.4')
    .withEnvironment({
      POSTGRES_DB: 'sin_retorno_vacio',
      POSTGRES_USER: 'srv',
      POSTGRES_PASSWORD: 'srv_dev_password',
    })
    .withExposedPorts(5432)
    .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
    .withStartupTimeout(120_000)
    .start();

  const dataSource = createDataSource({
    host: container.getHost(),
    port: container.getMappedPort(5432),
    username: 'srv',
    password: 'srv_dev_password',
    database: 'sin_retorno_vacio',
  });
  await dataSource.initialize();
  await applyMigrations(dataSource);
  return { container, dataSource };
}

export async function stopTestDatabase(db: TestDatabase): Promise<void> {
  if (db.dataSource.isInitialized) await db.dataSource.destroy();
  await db.container.stop();
}

export interface TestRedis {
  readonly container: StartedTestContainer;
  readonly client: Redis;
}

/** Redis 7 real para probar AES-GCM, GETDEL, cuota y rate limit. */
export async function startTestRedis(): Promise<TestRedis> {
  const container = await new GenericContainer('redis:7-alpine')
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/, 1))
    .withStartupTimeout(120_000)
    .start();
  const client = new Redis({
    host: container.getHost(),
    port: container.getMappedPort(6379),
    maxRetriesPerRequest: null,
    lazyConnect: false,
  });
  await client.ping();
  return { container, client };
}

export async function stopTestRedis(redis: TestRedis): Promise<void> {
  await redis.client.quit();
  await redis.container.stop();
}
