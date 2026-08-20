import { SpanKind } from '@opentelemetry/api';
import { ExportResultCode, hrTimeToMilliseconds } from '@opentelemetry/core';
import type { ExportResult } from '@opentelemetry/core';
import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace-base';
import type { ServiceName, SpanRecord } from '@otel-poc/contracts';
import { shouldTraceIncoming, shouldTraceOutgoing } from './http-trace-filter';

const PORT_TO_SERVICE: Record<number, ServiceName> = {
  3000: 'main-service',
  4001: 'inventory-service',
  4002: 'payment-service',
  4003: 'notification-service',
  4004: 'chain-service',
  4104: 'chain-rpc-node',
};

export const SPAN_EXPORTER = 'SPAN_EXPORTER';

export class MongoSpanExporter implements SpanExporter {
  private writes: Promise<void> = Promise.resolve();
  private collectionPromise: Promise<{
    insertMany: (docs: SpanRecord[], opts: { ordered: boolean }) => Promise<unknown>;
  }> | null = null;

  connect(): Promise<void> {
    this.collectionPromise = this.openCollection();
    return this.collectionPromise.then(() => undefined);
  }

  private async openCollection() {
    const { MongoClient } = await import('mongodb');
    const uri = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017';
    const dbName = process.env.MONGO_DB ?? 'otel_poc';
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 4000 });
    try {
      await client.connect();
      await client.db(dbName).command({ ping: 1 });
    } catch (err) {
      console.error(
        `MongoDB unreachable at ${uri} (db ${dbName}). Start mongod or run: docker compose up -d mongo`,
      );
      throw err;
    }
    const coll = client.db(dbName).collection<SpanRecord>('traces.spans');
    await coll.createIndex({ trace_id: 1, timestamp: 1 });
    return coll;
  }

  export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
    const job = this.write(spans);
    this.writes = this.writes.then(
      () => job,
      () => job,
    );
    void job.then(
      () => resultCallback({ code: ExportResultCode.SUCCESS }),
      () => resultCallback({ code: ExportResultCode.SUCCESS }),
    );
  }

  async forceFlush(): Promise<void> {
    await this.writes;
  }

  async shutdown(): Promise<void> {
    await this.forceFlush();
  }

  private async write(spans: ReadableSpan[]): Promise<void> {
    if (!this.collectionPromise) {
      this.collectionPromise = this.openCollection();
    }
    try {
      const coll = await this.collectionPromise;
      const docs = spans
        .map((span) => this.toRecord(span))
        .filter((d): d is SpanRecord => d !== null);
      if (docs.length === 0) return;
      await coll.insertMany(docs, { ordered: true });
    } catch (err) {
      console.error('span export failed (not blocking request path):', err);
    }
  }

  private toRecord(span: ReadableSpan): SpanRecord | null {
    const attrs = span.attributes;
    const url = String(
      attrs['http.url'] ?? attrs['url.full'] ?? attrs['http.target'] ?? '',
    );
    const host = String(attrs['http.host'] ?? attrs['server.address'] ?? '');
    const portAttr = attrs['net.peer.port'] ?? attrs['server.port'] ?? attrs['net.host.port'];
    const portFromUrl = this.portFromUrl(url) ?? this.portFromHost(host);
    const port = typeof portAttr === 'number' ? portAttr : portFromUrl;
    const method = String(attrs['http.method'] ?? attrs['http.request.method'] ?? '');
    const path =
      String(attrs['http.target'] ?? attrs['url.path'] ?? '') || this.pathFromUrl(url);
    const statusRaw =
      attrs['http.status_code'] ?? attrs['http.response.status_code'] ?? 0;
    const status_code = typeof statusRaw === 'number' ? statusRaw : Number(statusRaw) || 0;

    const isClient = span.kind === SpanKind.CLIENT;
    const isServer = span.kind === SpanKind.SERVER;
    if (isClient && !shouldTraceOutgoing(method, path || url)) return null;
    if (isServer && !shouldTraceIncoming(method, path || url || span.name)) return null;
    if (!isClient && !isServer) return null;

    const service: ServiceName =
      (port !== undefined ? PORT_TO_SERVICE[port] : undefined) ??
      (isServer ? 'main-service' : this.serviceFromUrl(url));

    const error_message = String(
      attrs['error.message'] ?? span.status.message ?? '',
    );

    return {
      trace_id: span.spanContext().traceId,
      span_id: span.spanContext().spanId,
      service,
      endpoint: `${method} ${path || url || span.name}`.trim(),
      status_code,
      duration_ms: Math.round(hrTimeToMilliseconds(span.duration)),
      error_message: error_message || undefined,
      timestamp: new Date(hrTimeToMilliseconds(span.startTime)).toISOString(),
    };
  }

  private portFromUrl(url: string): number | undefined {
    try {
      if (!url.startsWith('http')) return undefined;
      const parsed = new URL(url);
      if (parsed.port) return Number(parsed.port);
      return parsed.protocol === 'https:' ? 443 : 80;
    } catch {
      return undefined;
    }
  }

  private portFromHost(host: string): number | undefined {
    const m = host.match(/:(\d+)$/);
    return m ? Number(m[1]) : undefined;
  }

  private pathFromUrl(url: string): string {
    try {
      if (!url.startsWith('http')) return url;
      return new URL(url).pathname;
    } catch {
      return url;
    }
  }

  private serviceFromUrl(url: string): ServiceName {
    const port = this.portFromUrl(url);
    return (port !== undefined ? PORT_TO_SERVICE[port] : undefined) ?? 'main-service';
  }
}
