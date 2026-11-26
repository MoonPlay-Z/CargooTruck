import { createHash } from 'node:crypto';
import { Body, Controller, Get, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '@shared/presentation/guards/jwt-auth.guard';
import { LookupCompanyRifDto, SolveCaptchaDto } from '../application/dto';
import { IssueCaptchaUseCase } from '../application/use-cases/issue-captcha.use-case';
import { SolveCaptchaUseCase } from '../application/use-cases/solve-captcha.use-case';
import { LookupCompanyRifUseCase } from '../application/use-cases/lookup-company-rif.use-case';
import { RIF_REGISTRY_CONFIG, RifRegistryConfig } from '../application/ports';

interface HttpRequestLike {
  ip?: string;
  socket?: { remoteAddress?: string };
}

/**
 * Flujo de consulta de RIF en 3 pasos (separación CAPTCHA / consulta, según el
 * hallazgo de Cems en el foro):
 *   1. GET    /rif-registry/captcha        → imagen para MOSTRAR al operador
 *   2. POST   /rif-registry/captcha/solve → humano teclea el código (1 vez)
 *   3. POST   /rif-registry/lookup        → N consultas reutilizando la sesión
 *
 * No hay OCR automático por defecto: `ICaptchaReader` es Null*.
 */
@Controller('rif-registry')
@UseGuards(JwtAuthGuard)
export class RifRegistryController {
  constructor(
    private readonly issueCaptcha: IssueCaptchaUseCase,
    private readonly solveCaptcha: SolveCaptchaUseCase,
    private readonly lookup: LookupCompanyRifUseCase,
    @Inject(RIF_REGISTRY_CONFIG) private readonly config: RifRegistryConfig,
  ) {}

  @Get('captcha')
  public captcha(): Promise<unknown> {
    return this.issueCaptcha.execute();
  }

  @Post('captcha/solve')
  public solve(@Body() dto: SolveCaptchaDto): Promise<unknown> {
    return this.solveCaptcha.execute({ dto });
  }

  @Post('lookup')
  public verify(
    @Body() dto: LookupCompanyRifDto,
    @Req() request: HttpRequestLike,
  ): Promise<unknown> {
    return this.lookup.execute({ dto, ipHash: this.ipHash(request) });
  }

  private ipHash(request: HttpRequestLike): string {
    const ip = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
    return createHash('sha256').update(`${ip}:${this.config.baseUrl}`).digest('hex');
  }
}
