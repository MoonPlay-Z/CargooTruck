/**
 * Puerto del proveedor de identidad OpenStreetMap (OAuth 2.0).
 * `application/` sólo ve esta interfaz: ni HTTP ni credenciales.
 */

export interface OsmProfile {
  /** Identificador numérico de OSM, normalizado a string (bigint en SQL). */
  readonly id: string;
  readonly displayName: string;
}

export interface OsmConfig {
  readonly enabled: boolean;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  readonly userInfoUrl: string;
  readonly scopes: readonly string[];
  readonly timeoutMs: number;
  readonly stateTtlSeconds: number;
  readonly linkTtlSeconds: number;
  readonly ticketTtlSeconds: number;
}

export interface IOsmOAuthClient {
  /** `false` ⇒ `NullOsmOAuthClient`: ningún endpoint toca la red. */
  readonly enabled: boolean;
  /** URL de autorización con `state`; NO incluye el secreto. */
  authorizationUrl(state: string): string;
  /** Canjea el `code` y devuelve el perfil. El HTTP ocurre FUERA de transacción. */
  exchangeCode(code: string): Promise<OsmProfile>;
}

export const OSM_OAUTH_CLIENT = Symbol('IOsmOAuthClient');
export const OSM_CONFIG = Symbol('OsmConfig');
