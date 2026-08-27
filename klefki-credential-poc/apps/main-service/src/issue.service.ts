import * as crypto from 'crypto';
import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { AxiosError } from 'axios';
import { context, propagation, trace } from '@opentelemetry/api';
import { firstValueFrom } from 'rxjs';
import {
  triageRuntime,
  VALID_WALLET,
  type BulkIssueRequest,
  type BulkIssueResponse,
  type BulkStudentResult,
  type FailedStep,
  type IssueRequest,
  type IssueResponse,
  type ServiceName,
  type StepResult,
  type TriageDecision,
  type TriageFix,
} from '@klefki-poc/contracts';
import { applyAmountFix, buildErrorMessage, sleep } from './http-util';
import { TraceStore } from './trace.store';
import { MongoSpanExporter, SPAN_EXPORTER } from './tracing/mongo-span.exporter';
import { AiTriageService } from './ai/ai-triage.service';

const URLS = {
  template: process.env.TEMPLATE_URL ?? 'http://127.0.0.1:4001',
  monarcha: process.env.MONARCHA_URL ?? 'http://127.0.0.1:4002',
  notify: process.env.NOTIFY_URL ?? 'http://127.0.0.1:4003',
  onchain: process.env.ONCHAIN_URL ?? 'http://127.0.0.1:4004',
};

/** Klefki pipeline step order — mirrors real Klefki: validate template → Monarcha create → notify → on-chain mint */
const STEP_ORDER: ServiceName[] = [
  'template-service',
  'monarcha-service',
  'notify-service',
  'onchain-service',
];

function generateTraceId(): string {
  return crypto.randomBytes(16).toString('hex');
}

function generateSpanId(): string {
  return crypto.randomBytes(8).toString('hex');
}

/** ECONNREFUSED/ECONNRESET = crashed/unreachable process — not a transient retry condition */
function isOutage(message: string): boolean {
  return /ECONNREFUSED|ECONNRESET/i.test(message) && !/timeout/i.test(message);
}

@Injectable()
export class IssueService {
  private readonly stepPauseMs: number;
  private readonly resuming = new Set<string>();

  constructor(
    @Inject(HttpService) private readonly http: HttpService,
    @Inject(TraceStore) private readonly store: TraceStore,
    @Inject(SPAN_EXPORTER) private readonly exporter: MongoSpanExporter,
    @Inject(AiTriageService) private readonly aiTriage: AiTriageService,
  ) {
    this.stepPauseMs = Number(process.env.STEP_PAUSE_SECONDS ?? 5) * 1000;
  }

  /**
   * Fire-and-forget single credential issue. Returns immediately with the traceId;
   * the client polls GET /credential/:traceId to watch progress and detect pauses.
   */
  async startIssue(body: IssueRequest): Promise<{ traceId: string; accepted: true }> {
    const tracer = trace.getTracer('main-service');
    const span = tracer.startSpan('POST /credential/issue');
    const traceId = span.spanContext().traceId || generateTraceId();

    await this.patchStore(traceId, body, {
      traceId,
      in_progress: true,
      paused: false,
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
        console.error('issue background failed', err);
        await this.patchStore(traceId, body, {
          traceId,
          in_progress: false,
          paused: false,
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

  /**
   * Synchronous single credential issue (used by bulk batch).
   * Awaits the full pipeline (skipPause=true) and returns the complete IssueResponse.
   */
  async issueSync(body: IssueRequest): Promise<IssueResponse> {
    const tracer = trace.getTracer('main-service');
    const span = tracer.startSpan('POST /credential/issue-sync');
    const traceId = span.spanContext().traceId || generateTraceId();

    await this.patchStore(traceId, body, {
      traceId,
      in_progress: true,
      paused: false,
      current_step: 'starting',
      steps: [],
      spans: [],
      triage_decisions: [],
    });

    const ctx = trace.setSpan(context.active(), span);
    await context.with(ctx, async () => {
      try {
        await this.execute(body, traceId, 0, [], true);
      } catch (err) {
        console.error('issue-sync failed', err);
      } finally {
        span.end();
      }
    });

    return (await this.getIssue(traceId))!;
  }

  /** Resume a paused credential issue from the step that failed. */
  async resumeIssue(traceId: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const row = await this.store.getIssue(traceId);
    if (!row) return { ok: false, error: 'issue not found' };
    const response = row.response as unknown as IssueResponse;
    if (!response.paused || !response.awaiting_service) {
      return { ok: false, error: 'issue is not paused' };
    }
    const body = row.request as unknown as IssueRequest;
    await this.kickResume(traceId, body, response);
    return { ok: true };
  }

  /** Read the current status of a credential issue (used for polling). */
  async getIssue(traceId: string): Promise<IssueResponse | null> {
    const row = await this.store.getIssue(traceId);
    if (!row) return null;
    const response = row.response as unknown as IssueResponse;
    const live = await this.store.getTrace(traceId);
    return {
      ...response,
      traceId,
      steps: response.steps ?? [],
      spans: live.spans,
      triage_decisions: live.triage_decisions,
    };
  }

  /**
   * Sequential Bulk Credential Issue. Runs each student synchronously without
   * inter-step pauses (no kill-switch window in batch mode).
   */
  async bulkIssue(dto: BulkIssueRequest): Promise<BulkIssueResponse> {
    const batchId =
      dto.batchId ||
      `batch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const templateId = dto.credentialTemplateId || 'tmpl-classic-diploma';
    const students = dto.students || [];
    const results: BulkStudentResult[] = [];

    let successful = 0;
    let failed = 0;

    for (let i = 0; i < students.length; i++) {
      const student = students[i]!;
      const targetEmail = student.rectifiedEmail || student.emailAddress;
      const issueReq: IssueRequest = {
        credentialTemplateId: student.credentialTemplateId || templateId,
        amount: 25.0,
        holderEmail: targetEmail,
        notifyChannel: 'email',
        recipient: targetEmail,
        orderId: `${batchId}-${i + 1}`,
        walletAddress: student.walletAddress || VALID_WALLET,
        mintVc: true,
      };

      const traceId = generateTraceId();
      try {
        await this.patchStore(traceId, issueReq, {
          traceId, in_progress: true, paused: false, current_step: 'starting', steps: [], spans: [], triage_decisions: [],
        }, batchId, student as unknown as Record<string, unknown>);

        await this.execute(issueReq, traceId, 0, [], true);

        const issueRes = await this.getIssue(traceId);
        const stps = issueRes?.steps ?? [];
        const isSuccess = stps.every((st) => st.ok);
        if (isSuccess) successful++; else failed++;

        results.push({
          batchId,
          studentIndex: i + 1,
          student,
          traceId,
          success: isSuccess,
          steps: stps,
        });
      } catch (err) {
        failed++;
        results.push({
          batchId,
          studentIndex: i + 1,
          student,
          traceId,
          success: false,
          steps: [],
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return { batchId, total: students.length, successful, failed, results };
  }

  // ─── Private ──────────────────────────────────────────────────────────────

  private async kickResume(
    traceId: string,
    body: IssueRequest,
    response: IssueResponse,
  ): Promise<void> {
    if (this.resuming.has(traceId)) return;
    this.resuming.add(traceId);
    const awaiting = response.awaiting_service!;
    const startIndex = STEP_ORDER.indexOf(awaiting);
    const kept = (response.steps ?? []).filter((s) => s.ok);
    const tracer = trace.getTracer('main-service');
    const span = tracer.startSpan('resume /credential/issue');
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

  /**
   * Sequential pipeline. Pauses `stepPauseMs` before each step so the UI has
   * time to kill a service. When a service is unreachable (outage) or triage
   * escalates, marks the issue as paused so the user can investigate and resume.
   */
  private async execute(
    body: IssueRequest,
    traceId: string,
    startIndex: number,
    prior: StepResult[],
    skipPause = false,
  ): Promise<void> {
    const { credentialTemplateId, amount, holderEmail, mintVc, notifyChannel, recipient, orderId, walletAddress } = body;
    const steps = [...prior];

    const jobs: { name: ServiceName; fn: (fix?: TriageFix) => Promise<unknown> }[] = [
      {
        name: 'template-service',
        fn: () => this.post(`${URLS.template}/resolve`, { credentialTemplateId }, traceId),
      },
      {
        name: 'monarcha-service',
        fn: (fix) => this.post(`${URLS.monarcha}/credential/create`, {
          credentialTemplateId,
          holderEmail,
          mintVc: mintVc ?? false,
          amount: applyAmountFix(amount, fix),
        }, traceId),
      },
      {
        name: 'notify-service',
        fn: () => this.post(`${URLS.notify}/notify`, { channel: notifyChannel, recipient }, traceId),
      },
      {
        name: 'onchain-service',
        fn: () => this.post(`${URLS.onchain}/wallet/mint`, { orderId, walletAddress }, traceId),
      },
    ];

    for (let i = startIndex; i < jobs.length; i++) {
      const job = jobs[i]!;

      await this.patchStore(traceId, body, {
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
        await this.patchStore(traceId, body, {
          in_progress: false,
          paused: true,
          pause_kind: outage ? 'outage' : 'halt',
          awaiting_service: job.name,
          paused_for: `${holderEmail} · ${orderId}`,
          current_step: job.name,
          steps,
        });
        return;
      }
    }

    await this.exporter.forceFlush();
    const { spans, triage_decisions } = await this.store.getTrace(traceId);
    await this.store.saveIssue(traceId, { ...body }, {
      traceId,
      steps,
      spans,
      triage_decisions,
      in_progress: false,
      paused: false,
      current_step: 'done',
    });
  }

  private async patchStore(
    traceId: string,
    body: IssueRequest,
    partial: Record<string, unknown>,
    batchId?: string,
    studentMeta?: Record<string, unknown>,
  ): Promise<void> {
    const live = await this.store.getTrace(traceId);
    await this.store.saveIssue(
      traceId,
      { ...body },
      { traceId, ...partial, spans: live.spans, triage_decisions: live.triage_decisions },
      batchId,
      studentMeta,
    );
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

      // Dead process: do not ask the model to retry a crashed service.
      const decision: TriageDecision = isOutage(failedStep.error_message)
        ? {
            action: 'ESCALATE_TO_HUMAN',
            reason: `${name} is unreachable (${failedStep.error_message}) — stopping, not retrying a crashed process`,
            matched_pattern: 'ECONNREFUSED|ECONNRESET',
          }
        : await this.aiTriage.decide(failedStep, attemptCount);

      await this.exporter.forceFlush();
      if (traceId) {
        await this.store.attachErrorToLatestSpan(traceId, name, failedStep.error_message);
        await this.store.recordTriageDecision(traceId, failedStep, decision, attemptCount);
      }

      if (decision.action === 'RETRY_AS_IS') {
        const delay =
          decision.delaySeconds ??
          (decision as { delaySeconds?: number }).delaySeconds ??
          triageRuntime.retryDelaySeconds;
        await sleep(delay * 1000);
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
    const spanId = generateSpanId();
    headers.traceparent = `00-${traceId}-${spanId}-01`;
    const res = await firstValueFrom(this.http.post(url, payload, { headers }));
    return res.data;
  }
}
