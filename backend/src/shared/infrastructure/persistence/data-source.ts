import 'reflect-metadata';
import { DataSource, DataSourceOptions } from 'typeorm';
import { configuration } from '@config/configuration';

export const DATA_SOURCE = Symbol('DataSource');

/**
 * DataSource usado EXCLUSIVAMENTE para `QueryRunner` + SQL nativo.
 * No hay entidades ORM mapeadas: las migraciones SQL son la fuente de verdad
 * y los repositorios hacen el mapeo dominio ↔ fila explícitamente.
 */
export function createDataSource(overrides: Partial<DataSourceOptions> = {}): DataSource {
  const db = configuration().database;
  const options: DataSourceOptions = {
    type: 'postgres',
    host: db.host,
    port: db.port,
    username: db.username,
    password: db.password,
    database: db.database,
    entities: [],
    migrations: [],
    synchronize: false,
    logging: false,
    extra: {
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      // PostGIS debe estar disponible; fallar rápido si no.
      options: '-c search_path=public',
    },
  };
  return new DataSource({ ...options, ...overrides } as DataSourceOptions);
}

let singleton: DataSource | null = null;

export async function getDataSource(): Promise<DataSource> {
  if (singleton === null) {
    singleton = createDataSource();
  }
  if (!singleton.isInitialized) {
    await singleton.initialize();
  }
  return singleton;
}
