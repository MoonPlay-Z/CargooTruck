import { createHash, randomBytes } from 'node:crypto';

/** 256 bits de entropía en base64url: state, ticket y token de vinculación. */
export function newOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

/** En la base sólo se persiste el hash: una fuga de la tabla no permite reusar tokens. */
export function hashToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}
