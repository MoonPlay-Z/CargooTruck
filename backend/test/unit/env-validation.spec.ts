import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import {
  DEV_JWT_SECRET,
  INSECURE_JWT_SECRETS,
  MIN_PRODUCTION_JWT_SECRET_LENGTH,
  envValidationSchema,
} from '@config/env.validation';

const STRONG_SECRET = randomBytes(48).toString('hex');

function base(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    NODE_ENV: 'development',
    CEDULA_API_MODE: 'off',
    ...overrides,
  };
}

describe('envValidationSchema · JWT_SECRET', () => {
  it('desarrollo sin .env ⇒ usa el default de desarrollo (arranque permitido)', () => {
    expect(envValidationSchema(base()).JWT_SECRET).toBe(DEV_JWT_SECRET);
  });

  it('desarrollo con secreto fuerte ⇒ lo conserva sin alterarlo', () => {
    expect(envValidationSchema(base({ JWT_SECRET: STRONG_SECRET })).JWT_SECRET).toBe(
      STRONG_SECRET,
    );
  });

  it('producción con secreto fuerte ⇒ válido', () => {
    const result = envValidationSchema(
      base({ NODE_ENV: 'production', JWT_SECRET: STRONG_SECRET }),
    );
    expect(result.JWT_SECRET).toBe(STRONG_SECRET);
  });

  it('producción sin JWT_SECRET ⇒ falla con mensaje claro', () => {
    expect(() => envValidationSchema(base({ NODE_ENV: 'production' }))).toThrow(/JWT_SECRET/);
  });

  it('producción con secreto corto ⇒ exige la longitud mínima', () => {
    expect(() =>
      envValidationSchema(base({ NODE_ENV: 'production', JWT_SECRET: 'corto' })),
    ).toThrow(new RegExp(`al menos ${MIN_PRODUCTION_JWT_SECRET_LENGTH}`));
  });

  it.each([...INSECURE_JWT_SECRETS])(
    'producción rechaza el valor inseguro «%s»',
    (value: string) => {
      expect(() =>
        envValidationSchema(base({ NODE_ENV: 'production', JWT_SECRET: value })),
      ).toThrow(/valor por defecto|aleatorios/);
    },
  );

  it('la plantilla de .env.example queda prohibida en producción', () => {
    expect(INSECURE_JWT_SECRETS.has('cambia-este-secreto-en-produccion')).toBe(true);
    expect(MIN_PRODUCTION_JWT_SECRET_LENGTH).toBe(32);
  });

  it('sigue validando las credenciales de cedula.com.ve cuando el modo no es off', () => {
    expect(() =>
      envValidationSchema(
        base({
          NODE_ENV: 'production',
          JWT_SECRET: STRONG_SECRET,
          CEDULA_API_MODE: 'required',
        }),
      ),
    ).toThrow(/CEDULA_API_APP_ID/);
  });
});
