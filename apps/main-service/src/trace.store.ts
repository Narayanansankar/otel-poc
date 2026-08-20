import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type {
  FailedStep,
  ServiceName,
  SpanRecord,
  TriageDecision,
  TriageLogRecord,
} from '@otel-poc/contracts';
import {
  StoredCheckout,
  StoredSpan,
  StoredTriage,
  CheckoutDoc,
  SpanDoc,
  TriageDoc,
} from './schemas';

@Injectable()
export class TraceStore implements OnModuleInit {
  constructor(
    @InjectModel(StoredSpan.name) private readonly spans: Model<SpanDoc>,
    @InjectModel(StoredTriage.name) private readonly triage: Model<TriageDoc>,
    @InjectModel(StoredCheckout.name) private readonly checkouts: Model<CheckoutDoc>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.spans.syncIndexes();
    await this.triage.syncIndexes();
    await this.checkouts.syncIndexes();
  }

  async recordTriageDecision(
    traceId: string,
    failedStep: FailedStep,
    decision: TriageDecision,
    attemptNumber: number,
  ): Promise<TriageLogRecord> {
    const record: TriageLogRecord = {
      trace_id: traceId,
      service: failedStep.service,
      attempt_number: attemptNumber,
      action: decision.action,
      reason: decision.reason,
      matched_pattern: decision.matched_pattern,
      error_message: failedStep.error_message,
      timestamp: new Date().toISOString(),
    };
    await this.triage.create(record);
    return record;
  }

  async attachErrorToLatestSpan(
    traceId: string,
    service: ServiceName,
    error_message: string,
  ): Promise<void> {
    await this.spans.findOneAndUpdate(
      {
        trace_id: traceId,
        service,
        $or: [{ error_message: { $exists: false } }, { error_message: '' }],
      },
      { $set: { error_message } },
      { sort: { timestamp: -1 } },
    );
  }

  async getTrace(traceId: string): Promise<{
    spans: SpanRecord[];
    triage_decisions: TriageLogRecord[];
  }> {
    const spans = await this.spans
      .find({ trace_id: traceId })
      .sort({ timestamp: 1 })
      .lean();
    const triage_decisions = await this.triage
      .find({ trace_id: traceId })
      .sort({ timestamp: 1, attempt_number: 1 })
      .lean();
    return {
      spans: spans.map(toSpan),
      triage_decisions: triage_decisions.map(toTriage),
    };
  }

  async listRecent(): Promise<
    {
      trace_id: string;
      timestamp: string;
      in_progress?: boolean;
      current_step?: string;
      paused?: boolean;
      paused_for?: string;
      awaiting_service?: string;
      steps: { service: string; ok: boolean; attempts: number; finalDecision?: string }[];
    }[]
  > {
    const rows = await this.checkouts.find().sort({ created_at: -1 }).limit(40).lean();
    return rows.map((row) => {
      const response = row.response as {
        in_progress?: boolean;
        current_step?: string;
        paused?: boolean;
        paused_for?: string;
        awaiting_service?: string;
        steps?: { service: string; ok: boolean; attempts: number; finalDecision?: string }[];
      };
      return {
        trace_id: row.trace_id,
        timestamp: row.created_at.toISOString(),
        in_progress: response.in_progress,
        current_step: response.current_step,
        paused: response.paused,
        paused_for: response.paused_for,
        awaiting_service: response.awaiting_service,
        steps: response.steps ?? [],
      };
    });
  }

  async getCheckout(traceId: string) {
    return this.checkouts.findOne({ trace_id: traceId }).lean();
  }

  async saveCheckout(
    traceId: string,
    request: Record<string, unknown>,
    response: Record<string, unknown>,
  ): Promise<void> {
    await this.checkouts.updateOne(
      { trace_id: traceId },
      {
        $set: { request, response },
        $setOnInsert: { trace_id: traceId, created_at: new Date() },
      },
      { upsert: true },
    );
  }

  async clearTraces(): Promise<void> {
    await this.spans.deleteMany({});
    await this.triage.deleteMany({});
    await this.checkouts.deleteMany({});
  }
}

function toSpan(doc: SpanRecord): SpanRecord {
  return {
    trace_id: doc.trace_id,
    span_id: doc.span_id,
    service: doc.service,
    endpoint: doc.endpoint,
    status_code: doc.status_code,
    duration_ms: doc.duration_ms,
    error_message: doc.error_message,
    timestamp: doc.timestamp,
  };
}

function toTriage(doc: TriageLogRecord): TriageLogRecord {
  return {
    trace_id: doc.trace_id,
    service: doc.service,
    attempt_number: doc.attempt_number,
    action: doc.action,
    reason: doc.reason,
    matched_pattern: doc.matched_pattern,
    error_message: doc.error_message,
    timestamp: doc.timestamp,
  };
}
