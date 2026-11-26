import { Inject, Injectable } from '@nestjs/common';
import {
  CLOCK,
  IClock,
  ID_GENERATOR,
  IIdGenerator,
} from '@shared/application/ports/ports';
import { UseCase } from '@shared/application/use-case';
import {
  CAPTCHA_READER,
  CAPTCHA_SESSION_STORE,
  CAPTCHA_SOLVER,
  ICaptchaReader,
  ICaptchaSessionStore,
  ICaptchaSolver,
  IRifRegistryProvider,
  RIF_REGISTRY_CONFIG,
  RIF_REGISTRY_PROVIDER,
  RifRegistryConfig,
} from '../ports';
import { SeniatUnavailableError } from '../../domain';

export interface IssueCaptchaResult {
  readonly captchaId: string;
  /** `data:image/jpeg;base64,...` para poner en `<img src>` — MOSTRAR al operador. */
  readonly imageBase64: string;
  readonly expiresAt: number;
  /** true sólo si un `ICaptchaReader` enchufado resolvió el código (Null* ⇒ false). */
  readonly autoSolved: boolean;
}

/**
 * Paso 1: obtiene el CAPTCHA del SENIAT y guarda su `JSESSIONID` en una sesión
 * de servidor. El frontend MUESTRA la imagen; un humano la resuelve una vez y
 * esa sesión sirve para N consultas (hallazgo de Cems en el foro).

 * NO hay OCR por defecto. `ICaptchaReader` es el punto de extensión opcional
 * para "analizar" la imagen; Null* devuelve null y exige intervención humana.
 */
@Injectable()
export class IssueCaptchaUseCase implements UseCase<void, IssueCaptchaResult> {
  constructor(
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(RIF_REGISTRY_CONFIG) private readonly config: RifRegistryConfig,
    @Inject(RIF_REGISTRY_PROVIDER) private readonly provider: IRifRegistryProvider,
    @Inject(CAPTCHA_SESSION_STORE) private readonly sessions: ICaptchaSessionStore,
    @Inject(CAPTCHA_READER) private readonly reader: ICaptchaReader,
    @Inject(CAPTCHA_SOLVER) private readonly solver: ICaptchaSolver,
  ) {}

  public async execute(): Promise<IssueCaptchaResult> {
    const captcha = await this.provider.fetchCaptcha();
    if (captcha === null) throw new SeniatUnavailableError();

    const captchaId = this.ids.newId();
    await this.sessions.create(captchaId, captcha.cookies);

    let autoSolved = false;
    const autoCode = await this.reader.read(captcha.imageBase64);
    if (autoCode !== null) {
      const validated = await this.solver.solve({ code: autoCode, cookies: captcha.cookies });
      if (validated !== null) {
        await this.sessions.solve(captchaId, validated.code);
        autoSolved = true;
      }
    }

    return {
      captchaId,
      imageBase64: captcha.imageBase64,
      expiresAt: this.clock.now().getTime() + this.config.captchaSessionTtlSeconds * 1000,
      autoSolved,
    };
  }
}
