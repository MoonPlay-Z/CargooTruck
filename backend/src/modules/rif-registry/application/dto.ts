import { Transform } from 'class-transformer';
import { IsString, Matches, MinLength } from 'class-validator';
import { normalizeBusinessKey } from '@shared/domain';

const RIF_RE = /^[VEJGPC][0-9]{9}$/;

function CanonicalKey(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeBusinessKey(value) : value,
  );
}

/**
 * Consulta de RIF. Ya NO recibe credenciales de CAPTCHA: éstas viven en la
 * sesión del servidor (`GET /rif-registry/captcha` + `POST .../captcha/solve`).
 */
export class LookupCompanyRifDto {
  @CanonicalKey()
  @IsString()
  @Matches(RIF_RE)
  rif!: string;
}

/**
 * El operador teclea EXACTAMENTE lo que ve en la imagen (`1rve75`): el CAPTCHA
 * es case-sensitive, por eso NO se normaliza a mayúsculas ni se recorta.
 */
export class SolveCaptchaDto {
  @IsString()
  @MinLength(8)
  captchaId!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9]{4,10}$/)
  code!: string;
}
