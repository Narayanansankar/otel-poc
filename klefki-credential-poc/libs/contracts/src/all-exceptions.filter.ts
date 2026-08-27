import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const STATUS_ERROR_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  402: 'PAYMENT_REQUIRED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

export interface NormalizedErrorBody {
  ok: false;
  error: string;
  message: string;
  detail?: string;
  status: number;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log: Logger;

  constructor(private readonly serviceName: string) {
    this.log = new Logger(`${serviceName}:exception`);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const body = this.normalize(exception);
    this.log.error(
      JSON.stringify({
        service: this.serviceName,
        method: req?.method,
        path: req?.originalUrl ?? req?.url,
        status: body.status,
        error: body.error,
        message: body.message,
        detail: body.detail,
      }),
    );
    res.status(body.status).json(body);
  }

  private normalize(exception: unknown): NormalizedErrorBody {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const fallbackCode = STATUS_ERROR_CODES[status] ?? `HTTP_${status}`;
      const resp = exception.getResponse();
      if (resp && typeof resp === 'object') {
        const r = resp as Record<string, unknown>;
        const error = typeof r.error === 'string' ? r.error : fallbackCode;
        const detail = typeof r.detail === 'string' ? r.detail : undefined;
        const message =
          typeof r.message === 'string'
            ? r.message
            : detail ??
              (Array.isArray(r.message) ? r.message.join('; ') : exception.message);
        return { ok: false, error, message, detail, status };
      }
      return {
        ok: false,
        error: fallbackCode,
        message: typeof resp === 'string' ? resp : exception.message,
        status,
      };
    }
    const status = HttpStatus.INTERNAL_SERVER_ERROR;
    const message = exception instanceof Error ? exception.message : String(exception);
    return { ok: false, error: STATUS_ERROR_CODES[status]!, message, status };
  }
}
