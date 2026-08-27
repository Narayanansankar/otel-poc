import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { RequestLogStore } from './request-log.store';

export function extractTraceId(
  traceparent?: string | string[],
): string | undefined {
  const raw = Array.isArray(traceparent) ? traceparent[0] : traceparent;
  if (!raw) return undefined;
  const value = raw.trim();
  const parts = value.split('-');
  const traceId = parts.length >= 2 ? parts[1] : undefined;
  return traceId && /^[0-9a-f]{32}$/i.test(traceId) ? traceId.toLowerCase() : undefined;
}

export function bindRequestLogger(serviceName: string, store?: RequestLogStore) {
  const mw = new RequestLoggerMiddleware(serviceName, store);
  return (req: Request, res: Response, next: NextFunction) => mw.use(req, res, next);
}

export function shouldStoreRequest(path: string): boolean {
  const p = path.split('?')[0];
  if (
    p === '/health' ||
    p === '/traces' ||
    p.startsWith('/traces/') ||
    p === '/logs' ||
    p.startsWith('/admin/') ||
    p.startsWith('/assets/') ||
    p.endsWith('.js') ||
    p.endsWith('.css') ||
    p.endsWith('.html') ||
    p.endsWith('.ico') ||
    p === '/'
  ) {
    return false;
  }
  return true;
}

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly log: Logger;

  constructor(
    private readonly serviceName: string,
    private readonly store?: RequestLogStore,
  ) {
    this.log = new Logger(`${this.serviceName}:request`);
  }

  use(req: Request, res: Response, next: NextFunction): void {
    const start = Date.now();
    const traceparent = req.headers['traceparent'];
    const traceId = extractTraceId(traceparent);

    res.on('finish', () => {
      const entry = {
        service: this.serviceName,
        method: req.method,
        path: req.originalUrl ?? req.url,
        status: res.statusCode,
        duration_ms: Date.now() - start,
        trace_id: traceId,
        traceparent: Array.isArray(traceparent) ? traceparent[0] : traceparent,
        timestamp: new Date().toISOString(),
      };
      if (res.statusCode >= 400) {
        this.log.error(JSON.stringify(entry));
      } else {
        this.log.log(JSON.stringify(entry));
      }
      if (this.store && shouldStoreRequest(entry.path)) {
        void this.store.write(entry).catch(() => undefined);
      }
    });

    next();
  }
}
