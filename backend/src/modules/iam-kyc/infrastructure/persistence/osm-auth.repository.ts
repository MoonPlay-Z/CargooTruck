import { Injectable } from '@nestjs/common';
import { IOsmAuthRepository, OsmLink } from '../../domain';
import { SqlGateway } from './repositories';

type Row = Record<string, unknown>;

/**
 * Persistencia del flujo OAuth. Recibe SIEMPRE hashes: el token en claro sólo
 * existe en memoria y en la respuesta al navegador.
 */
@Injectable()
export class OsmAuthRepository implements IOsmAuthRepository {
  constructor(private readonly sql: SqlGateway) {}

  public async createState(tokenHash: string, expiresAt: Date): Promise<void> {
    await this.sql.write(
      `INSERT INTO osm_login_states (state_hash, expires_at) VALUES ($1, $2)`,
      [tokenHash, expiresAt],
    );
  }

  public async consumeState(tokenHash: string, now: Date): Promise<boolean> {
    const rows = await this.sql.writeReturning<Row>(
      `DELETE FROM osm_login_states
        WHERE state_hash = $1 AND expires_at > $2
        RETURNING state_hash`,
      [tokenHash, now],
    );
    return rows.length > 0;
  }

  public async createLinkToken(
    tokenHash: string,
    osmUserId: string,
    displayName: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.sql.write(
      `INSERT INTO osm_link_tokens (token_hash, osm_user_id, osm_display_name, expires_at)
       VALUES ($1, $2::bigint, $3, $4)`,
      [tokenHash, osmUserId, displayName, expiresAt],
    );
  }

  public async consumeLinkToken(tokenHash: string, now: Date): Promise<OsmLink | null> {
    const rows = await this.sql.writeReturning<Row>(
      `DELETE FROM osm_link_tokens
        WHERE token_hash = $1 AND expires_at > $2
        RETURNING osm_user_id, osm_display_name`,
      [tokenHash, now],
    );
    const row = rows[0];
    if (row === undefined) return null;
    return { osmUserId: String(row.osm_user_id), displayName: String(row.osm_display_name) };
  }

  public async createTicket(
    tokenHash: string,
    userCedula: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.sql.write(
      `INSERT INTO osm_login_tickets (ticket_hash, user_cedula, expires_at)
       VALUES ($1, $2, $3)`,
      [tokenHash, userCedula, expiresAt],
    );
  }

  public async findTicket(tokenHash: string, now: Date): Promise<string | null> {
    const rows = await this.sql.read<Row>(
      `SELECT user_cedula FROM osm_login_tickets
        WHERE ticket_hash = $1 AND expires_at > $2`,
      [tokenHash, now],
    );
    const row = rows[0];
    return row === undefined ? null : String(row.user_cedula);
  }

  public async consumeTicket(tokenHash: string, now: Date): Promise<boolean> {
    const rows = await this.sql.writeReturning<Row>(
      `DELETE FROM osm_login_tickets
        WHERE ticket_hash = $1 AND expires_at > $2
        RETURNING ticket_hash`,
      [tokenHash, now],
    );
    return rows.length > 0;
  }

  public async findCedulaByOsmId(osmUserId: string): Promise<string | null> {
    const rows = await this.sql.read<Row>(
      `SELECT user_cedula FROM osm_identities WHERE osm_user_id = $1::bigint`,
      [osmUserId],
    );
    const row = rows[0];
    return row === undefined ? null : String(row.user_cedula);
  }

  public async findLinkByCedula(cedula: string): Promise<OsmLink | null> {
    const rows = await this.sql.read<Row>(
      `SELECT osm_user_id, osm_display_name FROM osm_identities WHERE user_cedula = $1`,
      [cedula],
    );
    const row = rows[0];
    if (row === undefined) return null;
    return { osmUserId: String(row.osm_user_id), displayName: String(row.osm_display_name) };
  }

  public async link(link: OsmLink, cedula: string, at: Date): Promise<void> {
    await this.sql.write(
      `INSERT INTO osm_identities (osm_user_id, osm_display_name, user_cedula, linked_at, last_login_at)
       VALUES ($1::bigint, $2, $3, $4, $4)
       ON CONFLICT (user_cedula) DO UPDATE
         SET osm_user_id = EXCLUDED.osm_user_id,
             osm_display_name = EXCLUDED.osm_display_name,
             linked_at = EXCLUDED.linked_at`,
      [link.osmUserId, link.displayName, cedula, at],
    );
  }

  public async touchLogin(cedula: string, at: Date): Promise<void> {
    await this.sql.write(
      `UPDATE osm_identities SET last_login_at = $2 WHERE user_cedula = $1`,
      [cedula, at],
    );
  }
}
