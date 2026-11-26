import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MinLength } from 'class-validator';
import { normalizeBusinessKey } from '@shared/domain';

const CEDULA_RE = /^[VE][0-9]{6,9}$/;

function CanonicalKey(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeBusinessKey(value) : value,
  );
}

export class LookupIdentityDto {
  @CanonicalKey()
  @IsString()
  @Matches(CEDULA_RE)
  cedula!: string;

  /** Nonce opaco de un solo uso emitido por `POST /identity/intent`. */
  @IsString()
  @MinLength(8)
  nonce!: string;

  @IsOptional()
  @IsString()
  captchaToken?: string;
}
