import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { DomainError } from '@shared/domain/errors';

interface HttpResponse {
  status(code: number): { json(body: unknown): void };
}

interface ErrorBody {
  readonly code: string;
  readonly message: string;
  readonly traceId: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

/** Nunca expone PII (cédula / RIF / placa) ni stack traces al cliente. */
function postgresCode(exception: unknown): string | null {
  if (typeof exception !== 'object' || exception === null || !('code' in exception)) return null;
  const code = (exception as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  public catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<HttpResponse>();
    const traceId = globalThis.crypto.randomUUID();

    if (exception instanceof DomainError) {
      this.write(response, exception.httpStatus, {
        code: exception.code,
        message: exception.message,
        traceId,
        details: exception.details,
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      this.write(response, status, {
        code: `HTTP_${status}`,
        message: this.safeHttpMessage(exception),
        traceId,
      });
      return;
    }

    const pgCode = postgresCode(exception);
    if (pgCode === '23505') {
      this.write(response, 409, {
        code: 'DUPLICATE_BUSINESS_KEY',
        message: 'El recurso ya existe',
        traceId,
      });
      return;
    }
    if (pgCode === '23503' || pgCode === '23514' || pgCode === '23P01') {
      this.write(response, 422, {
        code: 'INTEGRITY_VIOLATION',
        message: 'La operación viola una restricción de integridad',
        traceId,
      });
      return;
    }
    if (pgCode === '40001' || pgCode === '40P01') {
      this.write(response, 409, {
        code: 'CONCURRENCY_CONFLICT',
        message: 'Conflicto de concurrencia; reintente la operación',
        traceId,
      });
      return;
    }

    this.logger.error(
      `Error no controlado [${traceId}]: ${exception instanceof Error ? exception.message : String(exception)}`,
    );
    this.write(response, 500, {
      code: 'INTERNAL_ERROR',
      message: 'Error interno del servidor',
      traceId,
    });
  }

  private safeHttpMessage(exception: HttpException): string {
    const raw = exception.getResponse();
    if (typeof raw === 'string') return raw;
    if (typeof raw === 'object' && raw !== null && 'message' in raw) {
      const message = (raw as { message?: unknown }).message;
      if (typeof message === 'string') return message;
      if (Array.isArray(message)) return 'Solicitud inválida';
    }
    return 'Solicitud inválida';
  }

  private write(response: HttpResponse, status: number, body: ErrorBody): void {
    response.status(status).json(body);
  }
}
