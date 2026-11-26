import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import { createDataSource } from '../data-source';

loadEnv();

interface MigrationRow {
  checksum: string;
}

function migrationsDirectory(): string {
  const candidates = [
    __dirname,
    join(process.cwd(), 'src/shared/infrastructure/persistence/migrations'),
    join(process.cwd(), 'dist/migrations'),
  ];
  const found = candidates.find((dir) =>
    existsSync(join(dir, '001_foundation.sql')),
  );
  if (found === undefined) {
    throw new Error('No se encontró el directorio de migraciones SQL');
  }
  return found;
}

function checksumOf(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

async function apply(dataSource: DataSource, dir: string, file: string, checksum: string): Promise<void> {
  const sql = readFileSync(join(dir, file), 'utf8');
  const runner = dataSource.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    // `pg` admite múltiples sentencias en una query sin parámetros.
    await runner.query(sql);
    await runner.query(
      'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)',
      [file, checksum],
    );
    await runner.commitTransaction();
    process.stdout.write(`  ✔ ${file}\n`);
  } catch (error) {
    await runner.rollbackTransaction();
    process.stderr.write(`  ✘ ${file}: ${error instanceof Error ? error.message : String(error)}\n`);
    throw error;
  } finally {
    await runner.release();
  }
}

async function main(): Promise<void> {
  const dataSource = createDataSource();
  await dataSource.initialize();
  try {
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename   text PRIMARY KEY,
        checksum   text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const dir = migrationsDirectory();
    const files = readdirSync(dir)
      .filter((name) => /^\d+[a-z]?_.*\.sql$/i.test(name))
      .sort();

    for (const file of files) {
      const checksum = checksumOf(readFileSync(join(dir, file), 'utf8'));
      const applied = (await dataSource.query(
        'SELECT checksum FROM schema_migrations WHERE filename = $1',
        [file],
      )) as MigrationRow[];
      if (applied.length === 0) {
        await apply(dataSource, dir, file, checksum);
        continue;
      }
      if (applied[0]?.checksum !== checksum) {
        throw new Error(`La migración ${file} ya aplicada cambió su checksum. No se permite editar migraciones.`);
      }
      process.stdout.write(`  · ${file} (ya aplicada)\n`);
    }
    process.stdout.write('Migraciones OK.\n');
  } finally {
    await dataSource.destroy();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
