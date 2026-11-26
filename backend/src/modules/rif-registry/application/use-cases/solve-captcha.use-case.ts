import { Inject, Injectable } from '@nestjs/common';
import {
  CLOCK,
  IClock,
} from '@shared/application/ports/ports';
import { UseCase } from '@shared/application/use-case';
import {
  CAPTCHA_SESSION_STORE,
  CAPTCHA_SOLVER,
  ICaptchaSessionStore,
  ICaptchaSolver,
  RIF_REGISTRY_CONFIG,
  RifRegistryConfig,
} from '../ports';
import { SolveCaptchaDto } from '../dto';
import {
  CaptchaSessionExpiredError,
  InvalidCaptchaCodeError,
} from '../../domain';

export interface SolveCaptchaInput {
  readonly dto: SolveCaptchaDto;
}
export interface SolveCaptchaResult {
  readonly captchaId: string;
  readonly solved: true;
  readonly expiresAt: number;
}

/** Paso 2: el operador teclea el código; la sesión queda lista para consultar. */
@Injectable()
export class SolveCaptchaUseCase implements UseCase<SolveCaptchaInput, SolveCaptchaResult> {
  constructor(
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(RIF_REGISTRY_CONFIG) private readonly config: RifRegistryConfig,
    @Inject(CAPTCHA_SESSION_STORE) private readonly sessions: ICaptchaSessionStore,
    @Inject(CAPTCHA_SOLVER) private readonly solver: ICaptchaSolver,
  ) {}

  public async execute(input: SolveCaptchaInput): Promise<SolveCaptchaResult> {
    const session = await this.sessions.get(input.dto.captchaId);
    if (session === null) throw new CaptchaSessionExpiredError();

    // Case-sensitive intencional: el CAPTCHA del SENIAT mezcla mayúsculas/minúsculas.
    const validated = await this.solver.solve({
      code: input.dto.code,
      cookies: session.cookies,
    });
    if (validated === null) throw new InvalidCaptchaCodeError();
    await this.sessions.solve(input.dto.captchaId, validated.code);

    return {
      captchaId: input.dto.captchaId,
      solved: true,
      expiresAt: this.clock.now().getTime() + this.config.captchaSessionTtlSeconds * 1000,
    };
  }
}
