import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { MongoSpanExporter } from './tracing/mongo-span.exporter';
import { shouldTraceIncoming, shouldTraceOutgoing } from './tracing/http-trace-filter';

export const spanExporter = new MongoSpanExporter();

const sdk = new NodeSDK({
  serviceName: 'main-service',
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      '@opentelemetry/instrumentation-mongodb': { enabled: false },
      '@opentelemetry/instrumentation-http': {
        ignoreIncomingRequestHook: (req) =>
          !shouldTraceIncoming(req.method ?? 'GET', req.url ?? ''),
        ignoreOutgoingRequestHook: (options) =>
          !shouldTraceOutgoing(options.method ?? 'GET', options.path ?? ''),
      },
    }),
  ],
  spanProcessors: [new SimpleSpanProcessor(spanExporter)],
});

sdk.start();
void spanExporter.connect();
