import {
  Cedula,
  computeRifCheckDigit,
  Rif,
} from '@shared/domain';
import { SeniatRifCheckDigitCalculator } from '@shared/infrastructure/messaging/rif-check-digit';
import {
  buildFullName,
  normalizeProviderRif,
} from '@modules/identity-lookup/domain';
import {
  CedulaApiClient,
  redactUrl,
} from '@modules/identity-lookup/infrastructure/cedula-api.client';
import { IdentityLookupConfig } from '@modules/identity-lookup/application/ports';

const config: IdentityLookupConfig = {
  mode: 'optional',
  configured: true,
  baseUrl: 'https://api.cedula.com.ve/api/v1',
  appId: '9714',
  token: 'super-secret-token',
  timeoutMs: 3000,
  localQuotaPerHour: 60,
  cacheTtlSeconds: 2_592_000,
  lookupTtlSeconds: 600,
  intentTtlSeconds: 300,
  ratePerIp: 5,
  ratePerDocument: 3,
  secret: 'test-secret',
};

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as unknown as Response;
}

describe('Dígito verificador del RIF (algoritmo verificado ci_to_rif)', () => {
  // Fixtures calculados con la implementación GPLv3 del proveedor.
  it.each([
    ['V', '12345678', '1', 'V123456781'],
    ['V', '10000008', '1', 'V100000081'], // caso borde rem=1: el oficial da 1, no 0
    ['V', '1234567', '0', 'V012345670'], // cédula corta: DV depende de la longitud original
    ['E', '12345678', '8', 'E123456788'],
  ])('%s%s → DV %s (%s)', (letter, digits, dv, expectedRif) => {
    expect(computeRifCheckDigit(letter, digits)).toBe(dv);
    const calculator = new SeniatRifCheckDigitCalculator();
    const cedula = Cedula.create(`${letter}${digits}`);
    expect(Rif.fromCedula(cedula, calculator.compute).value).toBe(expectedRif);
  });

  it('soporta letras jurídicas (J/G/P) aunque no sean cédulas', () => {
    expect(computeRifCheckDigit('J', '12345678')).toBe('4');
    expect(Rif.create('J123456784').value).toBe('J123456784');
  });

  it('rechaza letras no soportadas', () => {
    expect(() => computeRifCheckDigit('X', '12345678')).toThrow();
  });
});

describe('normalizeProviderRif (anti-corruption layer)', () => {
  const cedula = Cedula.create('V12345678');

  it('acepta el formato canónico esperado (letra + 8 dígitos + DV)', () => {
    expect(normalizeProviderRif('V123456781', 'V', cedula)?.value).toBe('V123456781');
  });

  it('normaliza RIF con guiones y minúsculas', () => {
    expect(normalizeProviderRif('v-12345678-1', 'V', cedula)?.value).toBe('V123456781');
  });

  it('prefija la nacionalidad cuando vienen sólo 9 dígitos', () => {
    expect(normalizeProviderRif('123456781', 'V', cedula)?.value).toBe('V123456781');
  });

  it('calcula el DV si faltara (letra + 8 dígitos)', () => {
    expect(normalizeProviderRif('V12345678', 'V', cedula)?.value).toBe('V123456781');
  });

  it('acepta únicamente el dígito verificador', () => {
    expect(normalizeProviderRif('1', 'V', cedula)?.value).toBe('V123456781');
  });

  it('rechaza un RIF de OTRA persona (protege chk_natural_rif_from_cedula)', () => {
    expect(normalizeProviderRif('V999999990', 'V', cedula)).toBeNull();
  });

  it('rechaza discrepancia de nacionalidad', () => {
    expect(normalizeProviderRif('V123456781', 'E', cedula)).toBeNull();
  });

  it('devuelve null en valores ausentes o basura (degrada, no lanza)', () => {
    expect(normalizeProviderRif(undefined, 'V', cedula)).toBeNull();
    expect(normalizeProviderRif('BASURA', 'V', cedula)).toBeNull();
  });
});

describe('buildFullName', () => {
  it('compone Title Case con componentes opcionales', () => {
    expect(
      buildFullName({
        primerNombre: 'JUAN',
        segundoNombre: 'CARLOS',
        primerApellido: 'PÉREZ',
        segundoApellido: 'GÓMEZ',
      }),
    ).toBe('Juan Carlos Pérez Gómez');
  });

  it('omite segundos nombres/apellidos vacíos', () => {
    expect(
      buildFullName({ primerNombre: 'MARIA', primerApellido: 'RODRIGUEZ' }),
    ).toBe('Maria Rodriguez');
  });

  it('devuelve null si el plan no incluye nombres', () => {
    expect(buildFullName({})).toBeNull();
  });
});

describe('redactUrl', () => {
  it('nunca expone app_id ni token', () => {
    const url =
      'https://api.cedula.com.ve/api/v1?app_id=9714&token=super-secret-token&cedula=12345678';
    const redacted = redactUrl(url);
    expect(redacted).not.toContain('super-secret-token');
    expect(redacted).not.toContain('app_id=9714');
    expect(redacted).toContain('cedula=12345678');
    expect(redacted).toContain('token=***');
  });
});

describe('CedulaApiClient (HTTP 200 con errores en el body)', () => {
  const cedula = Cedula.create('V12345678');
  let fetchSpy: jest.SpyInstance;

  afterEach(() => {
    fetchSpy?.mockRestore();
  });

  function mockFetch(body: unknown, ok = true): void {
    fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(ok ? jsonResponse(body) : ({ ok: false, status: 500 } as unknown as Response));
  }

  it('mapea FOUND con rif, nombres y cne', async () => {
    mockFetch({
      error: false,
      error_str: false,
      data: {
        nacionalidad: 'V',
        cedula: 12345678,
        rif: 'V123456781',
        primer_nombre: 'JUAN',
        segundo_nombre: 'CARLOS',
        primer_apellido: 'PEREZ',
        segundo_apellido: 'GOMEZ',
        cne: { estado: 'DISTRITO CAPITAL', municipio: 'LIBERTADOR', parroquia: 'CANDELARIA', centro_electoral: 'CE' },
        request_date: '2026-11-25',
      },
    });
    const result = await new CedulaApiClient(config).fetchByCedula(cedula);
    expect(result.kind).toBe('FOUND');
    if (result.kind === 'FOUND') {
      expect(result.person.rif).toBe('V123456781');
      expect(result.person.nacionalidad).toBe('V');
      expect(result.person.cne?.estado).toBe('DISTRITO CAPITAL');
    }
  });

  it('envía SÓLO los dígitos de la cédula y credenciales en query', async () => {
    mockFetch({ error: true, error_str: 'RECORD_NOT_FOUND', data: false });
    await new CedulaApiClient(config).fetchByCedula(cedula);
    const calledUrl = String(fetchSpy.mock.calls[0]?.[0]);
    expect(calledUrl).toContain('cedula=12345678');
    expect(calledUrl).not.toContain('cedula=V12345678');
    expect(calledUrl).toContain('app_id=9714');
  });

  it.each([
    ['RECORD_NOT_FOUND', 'NOT_FOUND'],
    ['MAX_NUM_REQUEST', 'MAX_NUM_REQUEST'],
    ['INVALID_TOKEN', 'INVALID_TOKEN'],
    ['URL_ERROR', 'URL_ERROR'],
    ['DB_ERROR', 'DB_ERROR'],
  ])(' interpreta error_str=%s', async (code, expected) => {
    mockFetch({ error: true, error_str: code, data: false });
    const result = await new CedulaApiClient(config).fetchByCedula(cedula);
    if (expected === 'NOT_FOUND') {
      expect(result.kind).toBe('NOT_FOUND');
    } else {
      expect(result.kind).toBe('ERROR');
      if (result.kind === 'ERROR') expect(result.code).toBe(expected);
    }
  });

  it('trata un body malformado como MALFORMED', async () => {
    mockFetch('no-json-object');
    const result = await new CedulaApiClient(config).fetchByCedula(cedula);
    expect(result.kind).toBe('ERROR');
    if (result.kind === 'ERROR') expect(result.code).toBe('MALFORMED');
  });

  it('fallo de red → NETWORK', async () => {
    fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNRESET'));
    const result = await new CedulaApiClient(config).fetchByCedula(cedula);
    expect(result.kind).toBe('ERROR');
    if (result.kind === 'ERROR') expect(result.code).toBe('NETWORK');
  });
});
