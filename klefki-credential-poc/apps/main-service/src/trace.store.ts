import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type {
  FailedStep,
  ServiceName,
  SpanRecord,
  TriageDecision,
  TriageLogRecord,
} from '@klefki-poc/contracts';
import {
  StoredIssue,
  StoredSpan,
  StoredTriage,
  IssueDoc,
  SpanDoc,
  TriageDoc,
} from './schemas';

@Injectable()
export class TraceStore implements OnModuleInit {
  constructor(
    @InjectModel(StoredSpan.name) private readonly spans: Model<SpanDoc>,
    @InjectModel(StoredTriage.name) private readonly triage: Model<TriageDoc>,
    @InjectModel(StoredIssue.name) private readonly issues: Model<IssueDoc>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.spans.syncIndexes();
    await this.triage.syncIndexes();
    await this.issues.syncIndexes();
  }

  async recordTriageDecision(
    traceId: string,
    failedStep: FailedStep,
    decision: TriageDecision,
    attemptNumber: number,
    batchId?: string,
  ): Promise<TriageLogRecord> {
    const record: TriageLogRecord = {
      trace_id: traceId,
      batch_id: batchId,
      service: failedStep.service,
      attempt_number: attemptNumber,
      action: decision.action,
      reason: decision.reason,
      matched_pattern: decision.matched_pattern,
      error_message: failedStep.error_message,
      timestamp: new Date().toISOString(),
      ai_explanation: decision.ai_explanation,
      ai_confidence: decision.ai_confidence,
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
    batch_id?: string;
    student_meta?: Record<string, unknown>;
  }> {
    const issue = await this.issues.findOne({ trace_id: traceId }).lean();
    const spans = await this.spans.find({ trace_id: traceId }).sort({ timestamp: 1 }).lean();
    const triage_decisions = await this.triage
      .find({ trace_id: traceId })
      .sort({ timestamp: 1, attempt_number: 1 })
      .lean();
    return {
      spans: spans.map((s) => ({ ...toSpan(s), batch_id: s.batch_id || issue?.batch_id })),
      triage_decisions: triage_decisions.map((t) => ({ ...toTriage(t), batch_id: t.batch_id || issue?.batch_id })),
      batch_id: issue?.batch_id,
      student_meta: issue?.student_meta,
    };
  }

  async getIssue(traceId: string): Promise<IssueDoc | null> {
    return this.issues.findOne({ trace_id: traceId }).exec();
  }

  async saveIssue(
    traceId: string,
    request: Record<string, unknown>,
    response: Record<string, unknown>,
    batchId?: string,
    studentMeta?: Record<string, unknown>,
  ): Promise<void> {
    const updateDoc: Record<string, unknown> = { request, response };
    // Mirror pause status fields for fast queries
    const r = response as { paused?: boolean; awaiting_service?: string };
    if (r.paused !== undefined) updateDoc.paused = r.paused;
    if (r.awaiting_service !== undefined) updateDoc.awaiting_service = r.awaiting_service;
    if (batchId) {
      updateDoc.batch_id = batchId;
      await this.spans.updateMany({ trace_id: traceId }, { $set: { batch_id: batchId } });
      await this.triage.updateMany({ trace_id: traceId }, { $set: { batch_id: batchId } });
    }
    if (studentMeta) updateDoc.student_meta = studentMeta;

    await this.issues.updateOne(
      { trace_id: traceId },
      {
        $set: updateDoc,
        $setOnInsert: { trace_id: traceId, created_at: new Date() },
      },
      { upsert: true },
    );
  }

  async listRecent(): Promise<{ trace_id: string; timestamp: string; batch_id?: string; student_name?: string }[]> {
    const rows = await this.issues.find().sort({ created_at: -1 }).limit(40).lean();
    return rows.map((row) => ({
      trace_id: row.trace_id,
      timestamp: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
      batch_id: row.batch_id,
      student_name: (row.student_meta as Record<string, string> | undefined)?.studentName,
    }));
  }

  async getBatchTraces(batchId: string): Promise<Record<string, unknown>[]> {
    return this.issues.find({ batch_id: batchId }).sort({ created_at: 1 }).lean();
  }

  async clearTraces(): Promise<void> {
    await this.spans.deleteMany({});
    await this.triage.deleteMany({});
    await this.issues.deleteMany({});
  }
}

function toSpan(doc: SpanRecord): SpanRecord {
  return {
    trace_id: doc.trace_id,
    batch_id: doc.batch_id,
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
    batch_id: doc.batch_id,
    service: doc.service,
    attempt_number: doc.attempt_number,
    action: doc.action,
    reason: doc.reason,
    matched_pattern: doc.matched_pattern,
    error_message: doc.error_message,
    timestamp: doc.timestamp,
    ai_explanation: doc.ai_explanation,
    ai_confidence: doc.ai_confidence,
  };
}
