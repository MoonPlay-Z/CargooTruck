import { StartOsmLoginUseCase } from '@modules/iam-kyc/application/use-cases/start-osm-login.use-case';
import { ExchangeOsmCodeUseCase } from '@modules/iam-kyc/application/use-cases/exchange-osm-code.use-case';
import type { OsmConfig } from '@modules/iam-kyc/application/ports/osm-oauth.interface';
import {
  IOsmAuthRepository,
  IUserRepository,
  OsmInvalidStateError,
  OsmLoginFailedError,
  OsmLoginUnavailableError,
} from '@modules/iam-kyc/domain';
import {
  HttpOsmOAuthClient,
  NullOsmOAuthClient,
} from '@modules/iam-kyc/infrastructure/osm-oauth.client';
import { IClock } from '@shared/application/ports/ports';
import { ITransactionManager } from '@shared/application/ports/transaction-manager.interface';

const config: OsmConfig = {
  enabled: true,
  clientId: 'cargootruck-client',
  clientSecret: 'super-secret',
  redirectUri: 'http://localhost:5173/auth/osm/callback',
  authorizeUrl: 'https://www.openstreetmap.org/oauth2/authorize',
  tokenUrl: 'https://www.openstreetmap.org/oauth2/token',
  userInfoUrl: 'https://api.openstreetmap.org/api/0.6/user/details.json',
  scopes: ['openid', 'read_prefs'],
  timeoutMs: 1_000,
  stateTtlSeconds: 600,
  linkTtlSeconds: 900,
  ticketTtlSeconds: 120,
};

const transactions = {
  runInTransaction: <T>(work: () => Promise<T>): Promise<T> => work(),
  currentRunner: () => null,
  currentContext: () => null,
} as unknown as ITransactionManager;

const clock: IClock = { now: () => new Date('2026-01-01T00:00:00.000Z') };

function repository(overrides: Partial<IOsmAuthRepository> = {}): IOsmAuthRepository {
  return {
    createState: async () => undefined,
    consumeState: async () => false,
    createLinkToken: async () => undefined,
    consumeLinkToken: async () => null,
    createTicket: async () => undefined,
    findTicket: async () => null,
    consumeTicket: async () => false,
    findCedulaByOsmId: async () => null,
    findLinkByCedula: async () => null,
    link: async () => undefined,
    touchLogin: async () => undefined,
    ...overrides,
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('HttpOsmOAuthClient', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('construye la URL de autorización con state y sin filtrar el secreto', () => {
    const client = new HttpOsmOAuthClient(config);
    const url = new URL(client.authorizationUrl('state-123'));

    expect(url.origin + url.pathname).toBe('https://www.openstreetmap.org/oauth2/authorize');
    expect(url.searchParams.get('client_id')).toBe('cargootruck-client');
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('openid read_prefs');
    expect(url.searchParams.get('state')).toBe('state-123');
    expect(client.authorizationUrl('state-123')).not.toContain('super-secret');
  });

  it('canjea el code y devuelve el perfil de OSM', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ access_token: 'osm-token', token_type: 'Bearer' }))
      .mockResolvedValueOnce(
        jsonResponse({ user: { id: 4242, display_name: 'Chofer OSM' } }),
      );

    const client = new HttpOsmOAuthClient(config);
    await expect(client.exchangeCode('auth-code')).resolves.toEqual({
      id: '4242',
      displayName: 'Chofer OSM',
    });

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0] ?? [];
    expect(tokenUrl).toBe(config.tokenUrl);
    expect(tokenInit?.method).toBe('POST');
    const body = tokenInit?.body as URLSearchParams;
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('auth-code');
    expect(body.get('redirect_uri')).toBe(config.redirectUri);
    // El secreto viaja en Basic auth, nunca en el cuerpo.
    expect(String(tokenInit?.body)).not.toContain('super-secret');

    const [profileUrl, profileInit] = fetchMock.mock.calls[1] ?? [];
    expect(profileUrl).toBe(config.userInfoUrl);
    expect((profileInit?.headers as Record<string, string>).Authorization).toBe('Bearer osm-token');
  });

  it('falla sin reintentos si OSM rechaza el code', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ error: 'invalid_grant' }, 400));
    const client = new HttpOsmOAuthClient(config);
    await expect(client.exchangeCode('bad-code')).rejects.toBeInstanceOf(OsmLoginFailedError);
  });

  it('el cliente nulo está deshabilitado y nunca toca la red', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch');
    const client = new NullOsmOAuthClient();

    expect(client.enabled).toBe(false);
    expect(() => client.authorizationUrl()).toThrow(OsmLoginUnavailableError);
    await expect(client.exchangeCode()).rejects.toBeInstanceOf(OsmLoginUnavailableError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('StartOsmLoginUseCase', () => {
  it('persiste el state HASHEADO y devuelve el state en claro a la URL', async () => {
    const createState = jest.fn<Promise<void>, [string, Date]>(async () => undefined);
    const client = new HttpOsmOAuthClient(config);
    const useCase = new StartOsmLoginUseCase(
      client,
      config,
      repository({ createState }),
      transactions,
      clock,
    );

    const result = await useCase.execute();
    const state = new URL(result.authorizeUrl).searchParams.get('state');

    expect(state).not.toBeNull();
    expect(createState).toHaveBeenCalledTimes(1);
    const [storedHash, expiresAt] = createState.mock.calls[0] ?? [];
    expect(storedHash).not.toBe(state);
    expect(String(storedHash)).toMatch(/^[a-f0-9]{64}$/);
    expect(expiresAt).toEqual(new Date('2026-01-01T00:10:00.000Z'));
  });

  it('responde 503 cuando OSM no está configurado', async () => {
    const useCase = new StartOsmLoginUseCase(
      new NullOsmOAuthClient(),
      { ...config, enabled: false },
      repository(),
      transactions,
      clock,
    );
    await expect(useCase.execute()).rejects.toBeInstanceOf(OsmLoginUnavailableError);
  });
});

describe('ExchangeOsmCodeUseCase', () => {
  function createUseCase(repo: IOsmAuthRepository, users: IUserRepository) {
    const client = new HttpOsmOAuthClient(config);
    return new ExchangeOsmCodeUseCase(client, config, repo, users, transactions, clock);
  }

  const users: IUserRepository = {
    insert: async () => undefined,
    findByCedula: async () => null,
    findByEmail: async () => null,
    findByIdentifier: async () => null,
  };

  it('rechaza un state ya usado o caducado SIN llamar a OSM', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch');
    const useCase = createUseCase(repository({ consumeState: async () => false }), users);

    await expect(useCase.execute({ code: 'code', state: 'state' })).rejects.toBeInstanceOf(
      OsmInvalidStateError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  it('emite un token de vinculación cuando el OSM no está asociado', async () => {
    const createLinkToken = jest.fn<Promise<void>, [string, string, string, Date]>(
      async () => undefined,
    );
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ access_token: 'osm-token' }))
      .mockResolvedValueOnce(jsonResponse({ user: { id: 7, display_name: 'Nuevo' } }));

    const useCase = createUseCase(
      repository({ consumeState: async () => true, createLinkToken }),
      users,
    );
    const result = await useCase.execute({ code: 'code', state: 'state' });

    expect(result.status).toBe('UNLINKED');
    if (result.status !== 'UNLINKED') throw new Error('estado inesperado');
    expect(result.displayName).toBe('Nuevo');
    expect(createLinkToken).toHaveBeenCalledTimes(1);
    const [storedHash] = createLinkToken.mock.calls[0] ?? [];
    expect(String(storedHash)).toMatch(/^[a-f0-9]{64}$/);
    jest.restoreAllMocks();
  });
});
