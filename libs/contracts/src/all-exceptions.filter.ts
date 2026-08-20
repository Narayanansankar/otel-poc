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
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
  504: 'GATEWAY_TIMEOUT',
};

export interface NormalizedErrorBody {
  ok: false;
  error: string;
  message: string;
  status: number;
  upstream?: { service?: string; status: number; error?: string; message: string };
}

interface AxiosLikeError {
  isAxiosError: true;
  message: string;
  code?: string;
  config?: { url?: string };
  response?: { status: number; data: unknown };
}

function isAxiosLikeError(err: unknown): err is AxiosLikeError {
  return typeof err === 'object' && err !== null && (err as { isAxiosError?: unknown }).isAxiosError === true;
}

/** Best-effort service name from a proxied call's URL, e.g. "127.0.0.1:4001" -> undefined, port 4001 -> "inventory-service". */
const PORT_TO_SERVICE: Record<string, string> = {
  '4001': 'inventory-service',
  '4002': 'payment-service',
  '4003': 'notification-service',
  '4004': 'chain-service',
  '4104': 'chain-rpc-node',
  '2526': 'smtp-sink',
};

function serviceFromUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const match = /:(\d+)/.exec(url);
  return match ? PORT_TO_SERVICE[match[1]!] : undefined;
}

/**
 * The one place every service's errors pass through before leaving the process.
 * Registered once per service via app.useGlobalFilters(...) — no per-endpoint
 * try/catch needed. Guarantees the HTTP response always carries a real
 * { error, message } body (so a caller never sees a bare "500 Internal Server
 * Error" for what was actually a 429 rate limit, a Mongo error, etc.), and logs
 * one structured line per failed request for whoever is reading this service's
 * logs directly.
 */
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
        upstream: body.upstream,
        traceparent: req?.headers?.['traceparent'],
        stack:
          !(exception instanceof HttpException) &&
          !isAxiosLikeError(exception) &&
          exception instanceof Error
            ? exception.stack
            : undefined,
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
        const message =
          typeof r.message === 'string'
            ? r.message
            : Array.isArray(r.message)
              ? r.message.join('; ')
              : exception.message;
        return { ok: false, error, message, status };
      }
      return {
        ok: false,
        error: fallbackCode,
        message: typeof resp === 'string' ? resp : exception.message,
        status,
      };
    }

    // A proxied call to a downstream microservice that this handler never
    // wrapped in its own try/catch (e.g. a plain infra passthrough). Don't
    // collapse it to this service's generic 500 — walk into the microservice's
    // actual response body so the real status/error/message survive.
    if (isAxiosLikeError(exception)) {
      const upstreamService = serviceFromUrl(exception.config?.url);
      if (exception.response) {
        const { status: upstreamStatus, data } = exception.response;
        const fallbackCode = STATUS_ERROR_CODES[upstreamStatus] ?? `HTTP_${upstreamStatus}`;
        const d = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
        const upstreamError = typeof d.error === 'string' ? d.error : fallbackCode;
        const upstreamMessage =
          typeof d.message === 'string'
            ? d.message
            : typeof data === 'string' && data.length > 0
              ? data
              : exception.message;
        return {
          ok: false,
          error: upstreamError,
          message: upstreamMessage,
          status: HttpStatus.BAD_GATEWAY,
          upstream: {
            service: upstreamService,
            status: upstreamStatus,
            error: upstreamError,
            message: upstreamMessage,
          },
        };
      }
      // No response at all — the downstream process never answered (down/timeout).
      return {
        ok: false,
        error: 'UPSTREAM_UNAVAILABLE',
        message: `${upstreamService ?? 'downstream service'} unreachable: ${exception.message}`,
        status: HttpStatus.BAD_GATEWAY,
        upstream: upstreamService ? { service: upstreamService, status: 0, message: exception.message } : undefined,
      };
    }

    const status = HttpStatus.INTERNAL_SERVER_ERROR;
    const message = exception instanceof Error ? exception.message : String(exception);
    return { ok: false, error: STATUS_ERROR_CODES[status]!, message, status };
  }
}
