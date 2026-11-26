import { hasValidRifCheckDigit, InvalidRifCheckDigitDomainError } from '@shared/domain';
import { VerifyCompanyRifUseCase } from '@modules/iam-kyc/application/use-cases/verify-company-rif.use-case';
import {
  CaptchaSessionExpiredError,
  CompanyRifInfo,
  decodeHtmlEntities,
  fromSnapshot,
  InvalidCaptchaCodeError,
  isJuridicalRif,
  JuridicalRifRequiredError,
  normalizeRifForSeniat,
  normalizeWhitespace,
  RifRegistro,
  RifRegistryOutcome,
  RifRegistrySnapshot,
  SeniatUnavailableError,
  toSnapshot,
} from '@modules/rif-registry/domain';
import {
  containsCaptchaMismatch,
  containsNoContribuyente,
  containsRegistroVencido,
  parseSeniatResponse,
} from '@modules/rif-registry/infrastructure/seniat-response.parser';
import {
  NullCaptchaSolver,
  OperatorCaptchaSolver,
} from '@modules/rif-registry/infrastructure/captcha-solver';
import { NullCaptchaReader } from '@modules/rif-registry/infrastructure/captcha-reader';
import {
  NullRifRegistryProvider,
  SeniatRifRegistryAdapter,
} from '@modules/rif-registry/infrastructure/seniat-rif-registry.adapter';
import { IssueCaptchaUseCase } from '@modules/rif-registry/application/use-cases/issue-captcha.use-case';
import { SolveCaptchaUseCase } from '@modules/rif-registry/application/use-cases/solve-captcha.use-case';
import { LookupCompanyRifUseCase } from '@modules/rif-registry/application/use-cases/lookup-company-rif.use-case';
import {
  ICaptchaReader,
  ICaptchaSessionStore,
  IRifRegistryCache,
  IRifRegistryProvider,
  RifRegistryConfig,
} from '@modules/rif-registry/application/ports';
import { VALID_COMPANY_RIF } from '@test/fixtures/company-rif';

const CONFIG: RifRegistryConfig = {
  enabled: false,
  baseUrl: 'https://contribuyente.seniat.gob.ve/BuscaRif',
  timeoutMs: 8000,
  cacheTtlSeconds: 2_592_000,
  lookupTtlSeconds: 600,
  cooldownSeconds: 300,
  captchaSessionTtlSeconds: 900,
};

const SENIAT_HTML = `
<html><body>
<table><tr><td>ruido</td></tr></table>
<table>
  <tr><td>&nbsp;</td></tr>
  <tr><td>J310156140 EMPRESA &Aacute;REA C.A. (AREA)</td></tr>
</table>
<table>
  <tr><td>Actividad Econ&oacute;mica: TRANSPORTE DE CARGA Condici&oacute;n: ACTIVO y Agente de Retenci&oacute;n del IVA.
  La condici&oacute;n de este contribuyente NO ES AGENTE DE RETENCION</td></tr>
</table>
</body></html>`;

const CLOCK = { now: () => new Date('2026-01-01T10:00:00Z') };
const IDS = { newId: () => 'cap-fijo' };

/** Respuesta HTTP falsa: expone `getSetCookie()` y `arrayBuffer()` (windows-1252). */
function fakeResponse(options: {
  readonly html?: string;
  readonly bytes?: Uint8Array;
  readonly cookies?: readonly string[];
  readonly ok?: boolean;
  readonly status?: number;
}): Response {
  const payload = options.bytes ?? Uint8Array.from(Buffer.from(options.html ?? '', 'utf8'));
  const cookies = options.cookies ?? [];
  const headers = {
    getSetCookie: () => cookies,
    get: (name: string) => (name.toLowerCase() === 'set-cookie' ? cookies.join(', ') : null),
  };
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    headers,
    arrayBuffer: async () => payload.buffer,
  } as unknown as Response;
}

interface StoredSession {
  readonly captchaId: string;
  readonly cookies: string;
  readonly code: string | null;
}

/** Store en memoria para los casos de uso; el real (Redis) se prueba en integración. */
function fakeSessionStore(initial: StoredSession | null = null): {
  store: ICaptchaSessionStore;
  created: Array<{ captchaId: string; cookies: string }>;
  solved: Array<{ captchaId: string; code: string }>;
  invalidated: string[];
} {
  let session: StoredSession | null = initial;
  const created: Array<{ captchaId: string; cookies: string }> = [];
  const solved: Array<{ captchaId: string; code: string }> = [];
  const invalidated: string[] = [];
  const store: ICaptchaSessionStore = {
    create: async (captchaId, cookies) => {
      created.push({ captchaId, cookies });
      session = { captchaId, cookies, code: null };
    },
    get: async (captchaId) =>
      session !== null && session.captchaId === captchaId ? { ...session } : null,
    solve: async (captchaId, code) => {
      solved.push({ captchaId, code });
      if (session !== null) session = { ...session, code };
    },
    findActive: async () =>
      session !== null && session.code !== null
        ? { captchaId: session.captchaId, cookies: session.cookies, code: session.code }
        : null,
    invalidate: async (captchaId) => {
      invalidated.push(captchaId);
      if (session?.captchaId === captchaId) session = null;
    },
  };
  return { store, created, solved, invalidated };
}

describe('RIF canónico del flujo "Registra tu empresa"', () => {
  it('J310156140 pasa formato, DV SENIAT y clasificación jurídica', () => {
    expect(VALID_COMPANY_RIF).toBe('J310156140');
    expect(hasValidRifCheckDigit(VALID_COMPANY_RIF)).toBe(true);
    expect(isJuridicalRif(VALID_COMPANY_RIF)).toBe(true);
  });
});

describe('Dos calculadores separados (respetando el código existente)', () => {
  it('hasValidRifCheckDigit usa la regla SENIAT: residuo 0 y 1 ⇒ DV 0', () => {
    expect(hasValidRifCheckDigit('J310156140')).toBe(true);
  });

  it('VerifyCompanyRifUseCase normaliza y valida localmente (sin red)', async () => {
    const useCase = new VerifyCompanyRifUseCase();
    await expect(useCase.execute({ dto: { rif: 'j-31015614-0' } })).resolves.toEqual({
      rif: 'J310156140',
      valid: true,
    });
  });

  it('rechaza un DV que no respeta la regla modulo 11', () => {
    expect(hasValidRifCheckDigit('J310156141')).toBe(false);
    expect(() => {
      if (!hasValidRifCheckDigit('J310156141')) throw new InvalidRifCheckDigitDomainError();
    }).toThrow(InvalidRifCheckDigitDomainError);
  });

  it('isJuridicalRif distingue empresas de personas naturales', () => {
    expect(isJuridicalRif('J310156140')).toBe(true);
    expect(isJuridicalRif('G123456789')).toBe(true);
    expect(isJuridicalRif('V123456781')).toBe(false);
    expect(isJuridicalRif('J12345678')).toBe(false);
  });
});

describe('Normalización de p_rif (instrucción del formulario SENIAT)', () => {
  it('limpia guiones/case y completa con ceros a la izquierda', () => {
    expect(normalizeRifForSeniat('j-31015614-0')).toBe('J310156140');
    expect(normalizeRifForSeniat('J31015614')).toBe('J031015614');
    expect(normalizeRifForSeniat('V10000008')).toBe('V010000008');
  });
});

describe('Decodificación HTML y parseo del SENIAT', () => {
  it('decodifica entidades nombradas y numéricas', () => {
    expect(decodeHtmlEntities('EMPRESA &Aacute;REA &amp; CIA&nbsp;S.A.')).toBe('EMPRESA ÁREA & CIA S.A.');
    expect(decodeHtmlEntities('&#193;REA')).toBe('ÁREA');
    expect(normalizeWhitespace('  A _ B\u00a0  C ')).toBe('A B C');
  });

  it('detecta CAPTCHA inválido, contribuyente inexistente y REGISTRO VENCIDO', () => {
    expect(containsCaptchaMismatch('<td>EL c&oacute;digo no coincide con la imagen.</td>')).toBe(true);
    expect(containsCaptchaMismatch(SENIAT_HTML)).toBe(false);
    expect(containsNoContribuyente('<td>No existe el contribuyente solicitado</td>')).toBe(true);
    expect(containsNoContribuyente(SENIAT_HTML)).toBe(false);
    expect(containsRegistroVencido('J310156140 REGISTRO VENCIDO')).toBe(true);
    expect(containsRegistroVencido(SENIAT_HTML)).toBe(false);
  });

  it('parsea razón social, siglas, actividad, condición y agente de retención', () => {
    const parsed = parseSeniatResponse(SENIAT_HTML);
    expect(parsed).not.toBeNull();
    expect(parsed?.rif).toBe('J310156140');
    expect(parsed?.nombre).toBe('EMPRESA ÁREA C.A.');
    expect(parsed?.siglas).toBe('AREA');
    expect(parsed?.registro).toBe(RifRegistro.ACTIVO);
    expect(parsed?.actividadEconomica).toBe('TRANSPORTE DE CARGA');
    expect(parsed?.condicion).toBe('ACTIVO');
    expect(parsed?.agenteRetencion).toBe('NO ES AGENTE DE RETENCION');
    expect(parseSeniatResponse('<html></html>')).toBeNull();
  });

  it('HTML REAL del SENIAT con paréntesis ANIDADOS ⇒ razón social limpia y siglas reales', () => {
    // Cabecera observada en contribuyente.seniat.gob.ve para J070339047:
    // `NOMBRE (SIGLAS) (NOMBRE (SIGLAS))`. Una sola pasada de regex deja basura.
    const html = `
      <html><body>
      <table><tr><td>RIF</td><td>CÉDULA O PASAPORTE</td></tr></table>
      <table>
        <tr><td>__________________________________ J070339047&nbsp;SERVICIOS GAUNA, C.A. (SERGAUCA) (SERVICIOS GAUNA C.A. (SERGAUCA))</td></tr>
      </table>
      <table>
        <tr><td>Actividad Econ&oacute;mica: OTRAS ACTIVIDADES DE SERVICIOS Condici&oacute;n: Contribuyente Ordinario del IVA y Agente de Retenci&oacute;n del IVA
        La condici&oacute;n de este contribuyente requiere la retenci&oacute;n del 75% del impuesto causado.</td></tr>
      </table>
      </body></html>`;
    const parsed = parseSeniatResponse(html);
    expect(parsed?.rif).toBe('J070339047');
    expect(parsed?.nombre).toBe('SERVICIOS GAUNA, C.A.');
    expect(parsed?.siglas).toBe('SERGAUCA');
    expect(parsed?.registro).toBe(RifRegistro.ACTIVO);
    expect(parsed?.actividadEconomica).toBe('OTRAS ACTIVIDADES DE SERVICIOS');
    expect(parsed?.condicion).toBe('Contribuyente Ordinario del IVA');
  });

  it('denominación expandida entre paréntesis NO se reporta como siglas', () => {
    const html = `
      <table></table>
      <table><tr><td>J310156140 COMPU OFERTAS T&amp;T, C.A. (COMPU OFERTAS T&amp;T, COMPAÑIA ANOMINA)</td></tr></table>
      <table><tr><td>Actividad Econ&oacute;mica: VENTA Condici&oacute;n: ACTIVO</td></tr></table>`;
    const parsed = parseSeniatResponse(html);
    expect(parsed?.nombre).toBe('COMPU OFERTAS T&T, C.A.');
    expect(parsed?.siglas).toBeNull();
  });

  it('marca REGISTRO VENCIDO sin perder la razón social', () => {
    const html = `
      <table></table>
      <table><tr><td>REGISTRO VENCIDO J310156140 EMPRESA VENCIDA C.A.</td></tr></table>
      <table><tr><td>Actividad Econ&oacute;mica: COMERCIO Condici&oacute;n: ACTIVO</td></tr></table>`;
    const parsed = parseSeniatResponse(html);
    expect(parsed?.registro).toBe(RifRegistro.VENCIDO);
    expect(parsed?.nombre).toBe('EMPRESA VENCIDA C.A.');
  });

  it('toSnapshot / fromSnapshot conservan siglas, registro y captchaId', () => {
    const snapshot = toSnapshot({
      rif: VALID_COMPANY_RIF,
      outcome: RifRegistryOutcome.FOUND,
      info: {
        rif: VALID_COMPANY_RIF,
        legalName: 'EMPRESA ÁREA C.A.',
        siglas: 'AREA',
        registro: RifRegistro.ACTIVO,
        actividadEconomica: 'TRANSPORTE',
        condicion: 'ACTIVO',
        agenteRetencion: null,
      },
      checkedAt: new Date('2026-01-01T09:00:00Z'),
      fromCache: false,
      captchaId: 'sesion-1',
    });
    expect(snapshot.siglas).toBe('AREA');
    expect(snapshot.registro).toBe(RifRegistro.ACTIVO);
    expect(snapshot.captchaId).toBe('sesion-1');
    expect(fromSnapshot(snapshot).info?.legalName).toBe('EMPRESA ÁREA C.A.');
  });
});

describe('CAPTCHA: sin evasión automática', () => {
  it('NullCaptchaSolver SIEMPRE devuelve null ⇒ CAPTCHA_REQUIRED', async () => {
    expect(await new NullCaptchaSolver().solve({ code: 'ABC123', cookies: 'JSESSIONID=x' })).toBeNull();
  });

  it('NullCaptchaReader NUNCA analiza la imagen (intervención humana)', async () => {
    expect(await new NullCaptchaReader().read('data:image/jpeg;base64,AAAA')).toBeNull();
  });

  it('OperatorCaptchaSolver valida y NO normaliza el código case-sensitive', async () => {
    const solver = new OperatorCaptchaSolver();
    expect(await solver.solve(null)).toBeNull();
    expect(await solver.solve({ code: 'x', cookies: 'short' })).toBeNull();
    expect(await solver.solve({ code: '1rve75', cookies: 'JSESSIONID=abc' })).toEqual({
      code: '1rve75',
      cookies: 'JSESSIONID=abc',
    });
  });

  it('NullRifRegistryProvider no hace red y devuelve UNAVAILABLE', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const provider = new NullRifRegistryProvider();
    expect((await provider.lookup('J310156140')).outcome).toBe(RifRegistryOutcome.UNAVAILABLE);
    expect(await provider.fetchCaptcha()).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('adaptador sin credenciales ⇒ CAPTCHA_REQUIRED, CERO fetch', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const adapter = new SeniatRifRegistryAdapter(CONFIG);
    const result = await adapter.lookup('J310156140', null);
    expect(result.outcome).toBe(RifRegistryOutcome.CAPTCHA_REQUIRED);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('fetchCaptcha devuelve la imagen y TODAS las cookies de la sesión', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      fakeResponse({
        bytes: Uint8Array.from([0xff, 0xd8, 0xff]),
        cookies: [
          'JSESSIONID=abc; Path=/BuscaRif; HttpOnly',
          'cookiesession1=X; Path=/; HttpOnly',
        ],
      }),
    );
    const captcha = await new SeniatRifRegistryAdapter(CONFIG).fetchCaptcha();
    expect(captcha?.imageBase64).toMatch(/^data:image\/jpeg;base64,/);
    expect(captcha?.cookies).toBe('JSESSIONID=abc; cookiesession1=X');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });

  it('adaptador con credenciales ⇒ exactamente UN intento, windows-1252 y FOUND', async () => {
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(fakeResponse({ html: SENIAT_HTML }));
    const adapter = new SeniatRifRegistryAdapter(CONFIG);
    const result = await adapter.lookup('J310156140', {
      code: '1rve75',
      cookies: 'JSESSIONID=abc',
    });
    expect(result.outcome).toBe(RifRegistryOutcome.FOUND);
    expect(result.info?.legalName).toBe('EMPRESA ÁREA C.A.');
    expect(result.info?.registro).toBe(RifRegistro.ACTIVO);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain('BuscaRif.jsp');
    expect(String((init as RequestInit).body)).toContain('p_rif=J310156140');
    expect(String((init as RequestInit).body)).toContain('codigo=1rve75');
    fetchSpy.mockRestore();
  });

  it('código que no coincide ⇒ CAPTCHA_REQUIRED (sin reintentos)', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      fakeResponse({
        html: '<table></table><table><tr><td>EL codigo no coincide con la imagen.</td></tr></table>',
      }),
    );
    const adapter = new SeniatRifRegistryAdapter(CONFIG);
    const result = await adapter.lookup('J310156140', {
      code: 'MALO',
      cookies: 'JSESSIONID=abc',
    });
    expect(result.outcome).toBe(RifRegistryOutcome.CAPTCHA_REQUIRED);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });

  it('timeout/error ⇒ UNAVAILABLE (sin reintentos)', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNRESET'));
    const adapter = new SeniatRifRegistryAdapter(CONFIG);
    const result = await adapter.lookup('J310156140', {
      code: '1rve75',
      cookies: 'JSESSIONID=abc',
    });
    expect(result.outcome).toBe(RifRegistryOutcome.UNAVAILABLE);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });
});

describe('Paso 1 · IssueCaptchaUseCase (MOSTRAR la imagen)', () => {
  const captchaProvider: IRifRegistryProvider = {
    fetchCaptcha: async () => ({
      imageBase64: 'data:image/jpeg;base64,AAAA',
      cookies: 'JSESSIONID=abc; cookiesession1=X',
    }),
    lookup: async () => {
      throw new Error('no debe consultarse aquí');
    },
  };

  it('SENIAT caído/desactivado ⇒ 503 SENIAT_UNAVAILABLE', async () => {
    const useCase = new IssueCaptchaUseCase(
      IDS as never,
      CLOCK as never,
      CONFIG,
      new NullRifRegistryProvider(),
      fakeSessionStore().store,
      new NullCaptchaReader(),
      new NullCaptchaSolver(),
    );
    await expect(useCase.execute()).rejects.toThrow(SeniatUnavailableError);
  });

  it('emite imagen + captchaId y NO resuelve el código por defecto', async () => {
    const fake = fakeSessionStore();
    const useCase = new IssueCaptchaUseCase(
      IDS as never,
      CLOCK as never,
      CONFIG,
      captchaProvider,
      fake.store,
      new NullCaptchaReader(),
      new OperatorCaptchaSolver(),
    );
    const result = await useCase.execute();
    expect(result.captchaId).toBe('cap-fijo');
    expect(result.imageBase64).toMatch(/^data:image\/jpeg;base64,/);
    expect(result.autoSolved).toBe(false);
    expect(result.expiresAt).toBe(CLOCK.now().getTime() + 900_000);
    expect(fake.created).toEqual([
      { captchaId: 'cap-fijo', cookies: 'JSESSIONID=abc; cookiesession1=X' },
    ]);
    expect(fake.solved).toHaveLength(0);
  });

  it('ICaptchaReader enchufado ⇒ marca autoSolved (punto de extensión, no activo)', async () => {
    const fake = fakeSessionStore();
    const reader: ICaptchaReader = { read: async () => '1rve75' };
    const useCase = new IssueCaptchaUseCase(
      IDS as never,
      CLOCK as never,
      { ...CONFIG, enabled: true },
      captchaProvider,
      fake.store,
      reader,
      new OperatorCaptchaSolver(),
    );
    const result = await useCase.execute();
    expect(result.autoSolved).toBe(true);
    expect(fake.solved).toEqual([{ captchaId: 'cap-fijo', code: '1rve75' }]);
  });
});

describe('Paso 2 · SolveCaptchaUseCase (operador teclea el código)', () => {
  const dto = { captchaId: 'cap-1', code: '1rve75' } as never;

  it('resuelve la sesión sin normalizar el código case-sensitive', async () => {
    const fake = fakeSessionStore({ captchaId: 'cap-1', cookies: 'JSESSIONID=A', code: null });
    const useCase = new SolveCaptchaUseCase(
      CLOCK as never,
      CONFIG,
      fake.store,
      new OperatorCaptchaSolver(),
    );
    await expect(useCase.execute({ dto })).resolves.toEqual({
      captchaId: 'cap-1',
      solved: true,
      expiresAt: CLOCK.now().getTime() + 900_000,
    });
    expect(fake.solved).toEqual([{ captchaId: 'cap-1', code: '1rve75' }]);
  });

  it('sesión inexistente/expirada ⇒ 409 CAPTCHA_SESSION_EXPIRED', async () => {
    const useCase = new SolveCaptchaUseCase(
      CLOCK as never,
      CONFIG,
      fakeSessionStore().store,
      new OperatorCaptchaSolver(),
    );
    await expect(useCase.execute({ dto })).rejects.toThrow(CaptchaSessionExpiredError);
  });

  it('Null* solver ⇒ 422 INVALID_CAPTCHA_CODE', async () => {
    const fake = fakeSessionStore({ captchaId: 'cap-1', cookies: 'JSESSIONID=A', code: null });
    const useCase = new SolveCaptchaUseCase(
      CLOCK as never,
      CONFIG,
      fake.store,
      new NullCaptchaSolver(),
    );
    await expect(useCase.execute({ dto })).rejects.toThrow(InvalidCaptchaCodeError);
  });
});

describe('Paso 3 · LookupCompanyRifUseCase', () => {
  function build(initial: StoredSession | null = null) {
    const audits: Array<Record<string, unknown>> = [];
    const lookups: string[] = [];
    const events: string[] = [];
    const cachedLookups: string[] = [];
    const cooldowns: number[] = [];
    const state = {
      outcome: RifRegistryOutcome.CAPTCHA_REQUIRED as RifRegistryOutcome,
      info: null as CompanyRifInfo | null,
    };
    const fake = fakeSessionStore(initial);
    const cache: IRifRegistryCache = {
      getCached: async () => null,
      putCached: async (rif) => {
        cachedLookups.push(rif);
      },
      isCoolingDown: async () => false,
      setCooldown: async () => {
        cooldowns.push(1);
      },
      putLookup: async (id) => {
        lookups.push(id);
      },
      consumeLookup: async () => null,
    };
    const provider: IRifRegistryProvider = {
      fetchCaptcha: async () => null,
      lookup: async (rif) => ({
        rif,
        outcome: state.outcome,
        info: state.info,
        checkedAt: new Date('2026-01-01T10:00:00Z'),
        fromCache: false,
        captchaId: null,
      }),
    };
    const repository = {
      record: async (_tx: unknown, entry: Record<string, unknown>) => {
        audits.push(entry);
      },
      findLatestForRif: async (_rif: string): Promise<RifRegistrySnapshot | null> => null,
    };
    const txm = {
      runInTransaction: async <T>(work: (tx: unknown) => Promise<T>): Promise<T> => work({}),
      currentRunner: () => null,
      currentContext: () => null,
    };
    let n = 0;
    const useCase = new LookupCompanyRifUseCase(
      txm as never,
      {
        publish: async (list: readonly { eventName: string }[]) => {
          events.push(...list.map((e) => e.eventName));
        },
      } as never,
      { newId: () => `id-${++n}` } as never,
      CLOCK as never,
      CONFIG,
      provider as never,
      cache as never,
      repository as never,
      fake.store,
    );
    return {
      useCase,
      audits,
      events,
      lookups,
      cachedLookups,
      cooldowns,
      provider,
      cache,
      repository,
      fake,
      state,
    };
  }

  it('rechaza cédulas V/E (ésas van a api.cedula.com.ve)', async () => {
    const { useCase } = build();
    await expect(
      useCase.execute({ dto: { rif: 'V123456781' } as never, ipHash: 'h' }),
    ).rejects.toThrow(JuridicalRifRequiredError);
  });

  it('DV inválido ⇒ INVALID sin llamar al proveedor', async () => {
    const { useCase, provider } = build();
    const spy = jest.spyOn(provider, 'lookup');
    const result = await useCase.execute({ dto: { rif: 'J310156141' } as never, ipHash: 'h' });
    expect(result.outcome).toBe(RifRegistryOutcome.INVALID);
    expect(spy).not.toHaveBeenCalled();
  });

  it('sin sesión ⇒ CAPTCHA_REQUIRED + needNewCaptcha, auditoría y evento (degrada a MANUAL)', async () => {
    const { useCase, audits, events, lookups } = build();
    const result = await useCase.execute({
      dto: { rif: 'J310156140' } as never,
      ipHash: 'h',
    });
    expect(result.outcome).toBe(RifRegistryOutcome.CAPTCHA_REQUIRED);
    expect(result.legalName).toBeNull();
    expect(result.needNewCaptcha).toBe(true);
    expect(audits).toHaveLength(1);
    expect(audits[0]?.outcome).toBe('CAPTCHA_REQUIRED');
    expect(events).toEqual(['CompanyRifLookupDeferred']);
    expect(lookups).toHaveLength(1);
  });

  it('sesión activa + FOUND ⇒ caché, CompanyRifVerified y needNewCaptcha=false', async () => {
    const { useCase, state, cachedLookups, events } = build({
      captchaId: 'sesion-1',
      cookies: 'JSESSIONID=A',
      code: '1rve75',
    });
    state.outcome = RifRegistryOutcome.FOUND;
    state.info = {
      rif: 'J310156140',
      legalName: 'EMPRESA ÁREA C.A.',
      siglas: 'AREA',
      registro: RifRegistro.ACTIVO,
      actividadEconomica: 'TRANSPORTE',
      condicion: 'ACTIVO',
      agenteRetencion: null,
    };
    const result = await useCase.execute({
      dto: { rif: 'J310156140' } as never,
      ipHash: 'h',
    });
    expect(result.outcome).toBe(RifRegistryOutcome.FOUND);
    expect(result.legalName).toBe('EMPRESA ÁREA C.A.');
    expect(result.registro).toBe(RifRegistro.ACTIVO);
    expect(result.needNewCaptcha).toBe(false);
    expect(cachedLookups).toEqual(['J310156140']);
    expect(events).toEqual(['CompanyRifVerified']);
  });

  it('código que no coincide CON sesión ⇒ INVALIDA la sesión (sin bucle)', async () => {
    const { useCase, fake, state } = build({
      captchaId: 'sesion-1',
      cookies: 'JSESSIONID=A',
      code: '1rve75',
    });
    state.outcome = RifRegistryOutcome.CAPTCHA_REQUIRED;
    const result = await useCase.execute({
      dto: { rif: 'J310156140' } as never,
      ipHash: 'h',
    });
    expect(result.needNewCaptcha).toBe(true);
    expect(fake.invalidated).toEqual(['sesion-1']);
  });

  it('UNAVAILABLE ⇒ cooldown, evento diferido y sin caché', async () => {
    const { useCase, state, cooldowns, cachedLookups, events } = build();
    state.outcome = RifRegistryOutcome.UNAVAILABLE;
    const result = await useCase.execute({
      dto: { rif: 'J310156140' } as never,
      ipHash: 'h',
    });
    expect(result.outcome).toBe(RifRegistryOutcome.UNAVAILABLE);
    expect(result.needNewCaptcha).toBe(false);
    expect(cooldowns).toHaveLength(1);
    expect(cachedLookups).toHaveLength(0);
    expect(events).toEqual(['CompanyRifLookupDeferred']);
  });

  it('caché hit ⇒ no consulta ni audita, pero entrega lookupId', async () => {
    const { useCase, cache, provider, audits } = build();
    const spy = jest.spyOn(provider, 'lookup');
    jest.spyOn(cache, 'getCached').mockResolvedValue({
      rif: 'J310156140',
      outcome: RifRegistryOutcome.FOUND,
      legalName: 'EMPRESA ÁREA C.A.',
      siglas: null,
      registro: RifRegistro.ACTIVO,
      actividadEconomica: null,
      condicion: null,
      agenteRetencion: null,
      checkedAt: '2026-01-01T09:00:00.000Z',
      fromCache: false,
      captchaId: null,
    });
    const result = await useCase.execute({
      dto: { rif: 'J310156140' } as never,
      ipHash: 'h',
    });
    expect(result.outcome).toBe(RifRegistryOutcome.FOUND);
    expect(result.legalName).toBe('EMPRESA ÁREA C.A.');
    expect(spy).not.toHaveBeenCalled();
    expect(audits).toHaveLength(0);
  });

  it('cooldown ⇒ sirve el último FOUND de la auditoría (replicación del foro)', async () => {
    const { useCase, cache, repository, provider } = build();
    jest.spyOn(cache, 'isCoolingDown').mockResolvedValue(true);
    jest.spyOn(repository, 'findLatestForRif').mockResolvedValue({
      rif: 'J310156140',
      outcome: RifRegistryOutcome.FOUND,
      legalName: 'EMPRESA DESDE AUDITORIA',
      siglas: null,
      registro: RifRegistro.ACTIVO,
      actividadEconomica: null,
      condicion: null,
      agenteRetencion: null,
      checkedAt: '2026-01-01T09:00:00.000Z',
      fromCache: false,
      captchaId: null,
    });
    const spy = jest.spyOn(provider, 'lookup');
    const result = await useCase.execute({
      dto: { rif: 'J310156140' } as never,
      ipHash: 'h',
    });
    expect(result.legalName).toBe('EMPRESA DESDE AUDITORIA');
    expect(spy).not.toHaveBeenCalled();
  });
});
