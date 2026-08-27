import { Body, Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import {
  BulkIssueRequestDto,
  IssueRequestDto,
  type StudentUploadRecord,
} from '@klefki-poc/contracts';
import { IssueService } from './issue.service';
import { TraceStore } from './trace.store';
import { logStore } from './log-store';
import { ServiceControlService, type ManagedServiceName } from './service-control.service';
import { AiEmailService } from './ai/ai-email.service';
import { isAiConfigured } from './ai/ai-client';

@Controller()
export class AppController {
  constructor(
    @Inject(IssueService) private readonly issues: IssueService,
    @Inject(TraceStore) private readonly store: TraceStore,
    @Inject(ServiceControlService) private readonly svc: ServiceControlService,
    @Inject(AiEmailService) private readonly aiEmail: AiEmailService,
  ) {}

  @Get('health')
  health(): { ok: true; app: 'klefki-credential-poc' } {
    return { ok: true, app: 'klefki-credential-poc' };
  }

  // ── Credential Issue Pipeline ──────────────────────────────────────────────

  /** Fire-and-forget: returns { traceId, accepted: true } immediately. Poll GET /credential/:traceId. */
  @Post('credential/issue')
  startIssue(@Body() body: IssueRequestDto) {
    return this.issues.startIssue(body);
  }

  /** Synchronous: awaits the full pipeline (skipPause=true) and returns IssueResponse. Used by bulk batch. */
  @Post('credential/issue-sync')
  issueSync(@Body() body: IssueRequestDto) {
    return this.issues.issueSync(body);
  }

  /** Poll this to watch live pipeline progress and detect pauses. */
  @Get('credential/:traceId')
  getIssue(@Param('traceId') traceId: string) {
    return this.issues.getIssue(traceId);
  }

  /** Resume a paused credential issue (after fixing the underlying problem). */
  @Post('credential/:traceId/resume')
  resumeIssue(@Param('traceId') traceId: string) {
    return this.issues.resumeIssue(traceId);
  }

  @Post('credential/rectify-emails')
  rectify(@Body() body: { students?: StudentUploadRecord[] }) {
    return this.aiEmail.rectifyStudentRecords(body.students || []);
  }

  @Get('admin/ai-status')
  aiStatus() {
    return { ai_configured: isAiConfigured(), provider: process.env.GROQ_API_KEY ? 'groq' : process.env.NVIDIA_API_KEY ? 'nvidia' : null };
  }

  @Post('credential/bulk-issue')
  bulkIssue(@Body() body: BulkIssueRequestDto) {
    return this.issues.bulkIssue(body);
  }

  // ── Service Kill-Switch (Admin) ────────────────────────────────────────────

  @Get('admin/services')
  serviceStatus() {
    return this.svc.status();
  }

  @Post('admin/services/:name/stop')
  stopService(@Param('name') name: string) {
    return this.svc.stop(name as ManagedServiceName);
  }

  @Post('admin/services/:name/start')
  startService(@Param('name') name: string) {
    return this.svc.start(name as ManagedServiceName);
  }

  // ── Traces & Logs ──────────────────────────────────────────────────────────

  @Get('batches/:batchId')
  batch(@Param('batchId') batchId: string) {
    return this.store.getBatchTraces(batchId);
  }

  @Get('traces')
  traces() {
    return this.store.listRecent();
  }

  @Get('traces/:traceId')
  trace(@Param('traceId') traceId: string) {
    return this.store.getTrace(traceId);
  }

  @Get('logs')
  logs(
    @Query('traceId') traceId?: string,
    @Query('service') service?: string,
    @Query('limit') limit?: string,
  ) {
    return logStore.query({
      trace_id: traceId,
      service,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('admin/clear-traces')
  clear() {
    return this.store.clearTraces();
  }
}
