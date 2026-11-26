import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATA_SOURCE } from '@shared/infrastructure/persistence/data-source';
import { AuditEntry, ILookupAudit } from '../application/ports';

/** Escritura fuera de transacción: la consulta de identidad NO abre txn SQL. */
@Injectable()
export class IdentityLookupAuditRepository implements ILookupAudit {
  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  public async record(entry: AuditEntry): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO identity_lookups
         (document_key, outcome, provider, provider_has_rif, provider_has_names,
          request_id, ip_hash)
       VALUES ($1, $2, 'CEDULA_COM_VE', $3, $4, $5, $6)`,
      [
        entry.documentKey,
        entry.outcome,
        entry.providerHasRif,
        entry.providerHasNames,
        entry.requestId,
        entry.ipHash,
      ],
    );
  }
}
