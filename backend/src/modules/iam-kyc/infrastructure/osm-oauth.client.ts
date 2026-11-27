import { Inject, Injectable } from '@nestjs/common';
import { OsmLoginFailedError, OsmLoginUnavailableError } from '../domain';
import {
  IOsmOAuthClient,
  OSM_CONFIG,
  OsmConfig,
  OsmProfile,
} from '../application/ports/osm-oauth.interface';

interface TokenPayload {
  readonly access_token?: unknown;
  readonly token_type?: unknown;
}

interface UserDetailsPayload {
  readonly user?: {
    readonly id?: unknown;
    readonly display_name?: unknown;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readToken(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  const token = (payload as TokenPayload).access_token;
  return typeof token === 'string' && token.length > 0 ? token : null;
}

function readProfile(payload: unknown): OsmProfile | null {
  if (!isRecord(payload)) return null;
  const user = (payload as UserDetailsPayload).user;
  if (!isRecord(user)) return null;
  const id = user.id;
  const displayName = user.display_name;
  if (typeof id !== 'number' && typeof id !== 'string') return null;
  if (typeof displayName !== 'string' || displayName.trim() === '') return null;
  return { id: String(id), displayName: displayName.trim() };
}

/**
 * Cliente OAuth 2.0 de OpenStreetMap. Un único intento por paso (sin reintentos
 * automáticos): si OSM falla, el usuario vuelve a pulsar el botón.
 */
@Injectable()
export class HttpOsmOAuthClient implements IOsmOAuthClient {
  public readonly enabled: boolean;

  constructor(@Inject(OSM_CONFIG) private readonly config: OsmConfig) {
    this.enabled = config.enabled;
  }

  public authorizationUrl(state: string): string {
    const url = new URL(this.config.authorizeUrl);
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('redirect_uri', this.config.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', this.config.scopes.join(' '));
    url.searchParams.set('state', state);
    return url.toString();
  }

  public async exchangeCode(code: string): Promise<OsmProfile> {
    const accessToken = await this.requestToken(code);
    return this.requestProfile(accessToken);
  }

  private async requestToken(code: string): Promise<string> {
    const credentials = Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`,
      'utf8',
    ).toString('base64');
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.redirectUri,
    });

    let response: Response;
    try {
      response = await fetch(this.config.tokenUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${credentials}`,
        },
        body,
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch {
      throw new OsmLoginFailedError();
    }

    if (!response.ok) throw new OsmLoginFailedError();
    const payload: unknown = await response.json().catch(() => null);
    const token = readToken(payload);
    if (token === null) throw new OsmLoginFailedError();
    return token;
  }

  private async requestProfile(accessToken: string): Promise<OsmProfile> {
    let response: Response;
    try {
      response = await fetch(this.config.userInfoUrl, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch {
      throw new OsmLoginFailedError();
    }

    if (!response.ok) throw new OsmLoginFailedError();
    const payload: unknown = await response.json().catch(() => null);
    const profile = readProfile(payload);
    if (profile === null) throw new OsmLoginFailedError();
    return profile;
  }
}

/** OSM_ENABLED=false (por defecto): cero red y endpoints en 503. */
@Injectable()
export class NullOsmOAuthClient implements IOsmOAuthClient {
  public readonly enabled = false;

  public authorizationUrl(): string {
    throw new OsmLoginUnavailableError();
  }

  public exchangeCode(): Promise<OsmProfile> {
    return Promise.reject(new OsmLoginUnavailableError());
  }
}
