import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { AxiosError } from 'axios';
import { context, propagation, trace } from '@opentelemetry/api';
import { firstValueFrom } from 'rxjs';
import {
  ATTEMPT_CAP_DEFAULT,
  RETRY_DELAY_SECONDS_DEFAULT,
  triage,
  type CheckoutRequest,
  type CheckoutResponse,
  type FailedStep,
  type ServiceName,
  type StepResult,
  type TriageConfig,
  type TriageDecision,
  type TriageFix,
} from '@otel-poc/contracts';
import { applyFix, buildErrorMessage, sleep } from './http-util';
import { TraceStore } from './trace.store';
import { MongoSpanExporter, SPAN_EXPORTER } from './tracing/mongo-span.exporter';

const URLS = {
  inventory: process.env.INVENTORY_URL ?? 'http://127.0.0.1:4001',
  payment: process.env.PAYMENT_URL ?? 'http://127.0.0.1:4002',
  notification: process.env.NOTIFICATION_URL ?? 'http://127.0.0.1:4003',
  chain: process.env.CHAIN_URL ?? 'http://127.0.0.1:4004',
};

const STEP_ORDER: ServiceName[] = [
  'inventory-service',
  'payment-service',
  'notification-service',
  'chain-service',
];

function isOutage(message: string): boolean {
  return /ECONNREFUSED|ECONNRESET/i.test(message) && !/timeout/i.test(message);
}

@Injectable()
export class CheckoutService {
  private readonly cfg: TriageConfig;
  private readonly stepPauseMs: number;
  private readonly resuming = new Set<string>();

  constructor(
    @Inject(HttpService) private readonly http: HttpService,
    @Inject(TraceStore) private readonly store: TraceStore,
    @Inject(SPAN_EXPORTER) private readonly exporter: MongoSpanExporter,
  ) {
    this.cfg = {
      attemptCap: Number(process.env.ATTEMPT_CAP ?? ATTEMPT_CAP_DEFAULT),
      retryDelaySeconds: Number(
        process.env.RETRY_DELAY_SECONDS ?? RETRY_DELAY_SECONDS_DEFAULT,
      ),
    };
    this.stepPauseMs = Number(process.env.STEP_PAUSE_SECONDS ?? 5) * 1000;
  }

  async startCheckout(body: CheckoutRequest): Promise<{ traceId: string; accepted: true }> {
    const tracer = trace.getTracer('main-service');
    const span = tracer.startSpan('POST /checkout');
    const traceId = span.spanContext().traceId;
    await this.store.saveCheckout(traceId, { ...body }, {
      traceId,
      in_progress: true,
      current_step: 'starting',
      steps: [],
      spans: [],
      triage_decisions: [],
    });
    const ctx = trace.setSpan(context.active(), span);
    void context.with(ctx, async () => {
      try {
        await this.execute(body, traceId, 0, []);
      } catch (err) {
        console.error('checkout background failed', err);
        await this.store.saveCheckout(traceId, { ...body }, {
          traceId,
          in_progress: false,
          current_step: 'done',
          steps: [],
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        span.end();
      }
    });
    return { traceId, accepted: true };
  }

  async resumeCheckout(traceId: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const row = await this.store.getCheckout(traceId);
    if (!row) return { ok: false, error: 'checkout not found' };
    const response = row.response as unknown as CheckoutResponse;
    if (!response.paused || !response.awaiting_service) {
      return { ok: false, error: 'checkout is not paused' };
    }
    const body = row.request as unknown as CheckoutRequest;
    await this.kickResume(traceId, body, response);
    return { ok: true };
  }

  async getCheckout(traceId: string): Promise<CheckoutResponse | null> {
    const row = await this.store.getCheckout(traceId);
    if (!row) return null;
    const response = row.response as unknown as CheckoutResponse;
    const live = await this.store.getTrace(traceId);
    return {
      ...response,
      traceId,
      steps: response.steps ?? [],
      spans: live.spans,
      triage_decisions: live.triage_decisions,
    };
  }

  private async kickResume(
    traceId: string,
    body: CheckoutRequest,
    response: CheckoutResponse,
  ): Promise<void> {
    if (this.resuming.has(traceId)) return;
    this.resuming.add(traceId);
    const awaiting = response.awaiting_service!;
    const startIndex = STEP_ORDER.indexOf(awaiting);
    const kept = (response.steps ?? []).filter((s) => s.ok);
    const tracer = trace.getTracer('main-service');
    const span = tracer.startSpan('resume /checkout');
    const ctx = trace.setSpan(context.active(), span);
    void context.with(ctx, async () => {
      try {
        await this.execute(body, traceId, Math.max(startIndex, 0), kept, true);
      } catch (err) {
        console.error('resume failed', err);
      } finally {
        span.end();
        this.resuming.delete(traceId);
      }
    });
  }

  private async execute(
    body: CheckoutRequest,
    traceId: string,
    startIndex: number,
    prior: StepResult[],
    skipPause = false,
  ) {
    const { sku, quantity, amount, cardNumber, notifyChannel, recipient, orderId, walletAddress } =
      body;
    const steps = [...prior];

    const jobs: { name: ServiceName; fn: (fix?: TriageFix) => Promise<unknown> }[] = [
      {
        name: 'inventory-service',
        fn: () => this.post(`${URLS.inventory}/reserve`, { sku, quantity }, traceId),
      },
      {
        name: 'payment-service',
        fn: (fix?: TriageFix) =>
          this.post(`${URLS.payment}/charge`, applyFix({ amount, cardNumber }, fix), traceId),
      },
      {
        name: 'notification-service',
        fn: () =>
          this.post(
            `${URLS.notification}/notify`,
            {
              channel: notifyChannel,
              recipient,
            },
            traceId,
          ),
      },
      {
        name: 'chain-service',
        fn: () => this.post(`${URLS.chain}/mint`, { orderId, walletAddress }, traceId),
      },
    ];

    for (let i = startIndex; i < jobs.length; i += 1) {
      const job = jobs[i]!;
      await this.patch(traceId, body, {
        in_progress: true,
        paused: false,
        current_step: job.name,
        steps,
      });
      if (!skipPause && this.stepPauseMs > 0) {
        await sleep(this.stepPauseMs);
      }
      const result = await this.runStep(job.name, job.fn, traceId);
      const withoutThis = steps.filter((s) => s.service !== job.name);
      withoutThis.push(result);
      steps.length = 0;
      steps.push(...withoutThis);

      if (!result.ok) {
        const outage = isOutage(result.error_message ?? '');
        await this.patch(traceId, body, {
          in_progress: false,
          paused: true,
          pause_kind: outage ? 'outage' : 'halt',
          awaiting_service: job.name,
          paused_for: `${recipient} · ${orderId}`,
          current_step: job.name,
          steps,
        });
        return;
      }
    }

    await this.exporter.forceFlush();
    const { spans, triage_decisions } = await this.store.getTrace(traceId);
    await this.store.saveCheckout(traceId, { ...body }, {
      traceId,
      steps,
      spans,
      triage_decisions,
      in_progress: false,
      paused: false,
      current_step: 'done',
    });
  }

  private async patch(
    traceId: string,
    body: CheckoutRequest,
    partial: Record<string, unknown>,
  ): Promise<void> {
    const live = await this.store.getTrace(traceId);
    await this.store.saveCheckout(traceId, { ...body }, {
      traceId,
      ...partial,
      spans: live.spans,
      triage_decisions: live.triage_decisions,
    });
  }

  private async runStep(
    name: ServiceName,
    callFn: (fix?: TriageFix) => Promise<unknown>,
    traceId: string,
    attemptCount = 1,
  ): Promise<StepResult> {
    try {
      const data = await callFn();
      return { service: name, ok: true, attempts: attemptCount, data };
    } catch (err) {
      const ax = err as AxiosError;
      const failedStep: FailedStep = {
        service: name,
        status_code: ax.response?.status,
        error_message: buildErrorMessage(err),
      };

      // A crashed/unreachable process (ECONNREFUSED/ECONNRESET) is not a transient
      // "try again" condition — retrying just calls a dead process again. Stop
      // immediately and escalate so a human finds out *why* it crashed, instead of
      // silently restarting or looping through the attempt cap first.
      const decision: TriageDecision = isOutage(failedStep.error_message)
        ? {
            action: 'ESCALATE_TO_HUMAN',
            reason: `${name} is unreachable (${failedStep.error_message}) — stopping, not retrying a crashed process`,
            matched_pattern: 'ECONNREFUSED|ECONNRESET',
          }
        : triage(failedStep, attemptCount, this.cfg);
      await this.exporter.forceFlush();
      await this.store.attachErrorToLatestSpan(traceId, name, failedStep.error_message);
      await this.store.recordTriageDecision(traceId, failedStep, decision, attemptCount);

      if (decision.action === 'RETRY_AS_IS') {
        await sleep((decision.delaySeconds ?? this.cfg.retryDelaySeconds) * 1000);
        return this.runStep(name, callFn, traceId, attemptCount + 1);
      }
      if (decision.action === 'RETRY_WITH_FIX') {
        return this.runStep(name, () => callFn(decision.fix), traceId, attemptCount + 1);
      }
      return {
        ...failedStep,
        service: name,
        ok: false,
        attempts: attemptCount,
        finalDecision: decision.action,
      };
    }
  }

  private async post(url: string, payload: unknown, traceId: string): Promise<unknown> {
    const headers: Record<string, string> = {};
    propagation.inject(context.active(), headers);
    if (!headers.traceparent) {
      const spanId =
        trace.getSpan(context.active())?.spanContext().spanId ?? '0000000000000001';
      headers.traceparent = `00-${traceId}-${spanId}-01`;
    }
    const res = await firstValueFrom(this.http.post(url, payload, { headers }));
    return res.data;
  }
}
