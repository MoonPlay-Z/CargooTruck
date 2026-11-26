import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  public check(): Record<string, string> {
    return { status: 'ok', service: 'sin-retorno-vacio' };
  }
}
