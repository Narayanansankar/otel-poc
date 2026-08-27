import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { MongoSpanExporter } from './tracing/mongo-span.exporter';
import { shouldTraceIncoming, shouldTraceOutgoing } from './tracing/http-trace-filter';

export const spanExporter = new MongoSpanExporter();

diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.ERROR);

const provider = new NodeTracerProvider({
  resource: new Resource({
    [SemanticResourceAttributes.SERVICE_NAME]: 'main-service',
  }),
});

provider.addSpanProcessor(new SimpleSpanProcessor(spanExporter));
provider.register();

registerInstrumentations({
  instrumentations: [
    new HttpInstrumentation({
      ignoreIncomingRequestHook: (req) =>
        !shouldTraceIncoming(req.method ?? 'GET', req.url ?? ''),
      ignoreOutgoingRequestHook: (options) =>
        !shouldTraceOutgoing(options.method ?? 'GET', options.path ?? ''),
    }),
  ],
});

console.log('main-service: OpenTelemetry HTTP instrumentation registered');
