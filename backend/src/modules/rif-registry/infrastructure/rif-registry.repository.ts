import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TxContext } from '@shared/application/ports/transaction-manager.interface';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import {
  IRifRegistryRepository,
  RifRegistryAuditEntry,
} from '../application/ports';
import { RifRegistrySnapshot } from '../domain';

type Row = Record<string, unknown>;

function str(value: unknown): string {
  return String(value);
}
function nullableStr(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}
function date(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

function mapRow(row: Row): RifRegistrySnapshot {
  return {
    rif: str(row.rif),
    outcome: str(row.outcome) as RifRegistrySnapshot['outcome'],
    legalName: nullableStr(row.legal_name),
    siglas: nullableStr(row.siglas),
    registro: nullableStr(row.registro),
    actividadEconomica: nullableStr(row.actividad_economica),
    condicion: nullableStr(row.condicion),
    agenteRetencion: nullableStr(row.agente_retencion),
    checkedAt: date(row.created_at).toISOString(),
    fromCache: false,
    captchaId: nullableStr(row.captcha_id),
  };
}

@Injectable()
export class RifRegistryRepository implements IRifRegistryRepository {
  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  public async record(tx: TxContext, entry: RifRegistryAuditEntry): Promise<void> {
    await tx.query(
      `INSERT INTO rif_registry_lookups
         (id, rif, outcome, legal_name, siglas, registro, actividad_economica,
          condicion, agente_retencion, provider, request_id, ip_hash, captcha_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'SENIAT',$10,$11,$12)`,
      [
        entry.id,
        entry.rif,
        entry.outcome,
        entry.legalName,
        entry.siglas,
        entry.registro,
        entry.actividadEconomica,
        entry.condicion,
        entry.agenteRetencion,
        entry.requestId,
        entry.ipHash,
        entry.captchaId,
      ],
    );
  }

  /** Sólo lectura, fuera de transacción; usado por el cotejo KYC. */
  public async findLatestForRif(rif: string): Promise<RifRegistrySnapshot | null> {
    const rows = (await this.dataSource.query(
      `SELECT * FROM rif_registry_lookups
        WHERE rif = $1 AND outcome = 'FOUND'
        ORDER BY created_at DESC LIMIT 1`,
      [rif],
    )) as Row[];
    return rows[0] === undefined ? null : mapRow(rows[0]);
  }
}
