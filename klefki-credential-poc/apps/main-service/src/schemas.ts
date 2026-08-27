import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type { ServiceName, TriageAction } from '@klefki-poc/contracts';

export type SpanDoc = HydratedDocument<StoredSpan>;

@Schema({ collection: 'traces.spans' })
export class StoredSpan {
  @Prop({ type: String, required: true })
  trace_id!: string;

  @Prop({ type: String, index: true })
  batch_id?: string;

  @Prop({ type: String, required: true })
  span_id!: string;

  @Prop({ type: String, required: true })
  service!: ServiceName;

  @Prop({ type: String, required: true })
  endpoint!: string;

  @Prop({ type: Number, required: true })
  status_code!: number;

  @Prop({ type: Number, required: true })
  duration_ms!: number;

  @Prop({ type: String })
  error_message?: string;

  @Prop({ type: String, required: true })
  timestamp!: string;
}

export const StoredSpanSchema = SchemaFactory.createForClass(StoredSpan);
StoredSpanSchema.index({ trace_id: 1, timestamp: 1 });
StoredSpanSchema.index({ batch_id: 1, timestamp: 1 });

export type TriageDoc = HydratedDocument<StoredTriage>;

@Schema({ collection: 'traces.triage_log' })
export class StoredTriage {
  @Prop({ type: String, required: true })
  trace_id!: string;

  @Prop({ type: String, index: true })
  batch_id?: string;

  @Prop({ type: String, required: true })
  service!: ServiceName;

  @Prop({ type: Number, required: true })
  attempt_number!: number;

  @Prop({ type: String, required: true })
  action!: TriageAction;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: String, default: null })
  matched_pattern!: string | null;

  @Prop({ type: String, required: true })
  error_message!: string;

  @Prop({ type: String, required: true })
  timestamp!: string;

  @Prop({ type: String })
  ai_explanation?: string;

  @Prop({ type: Number })
  ai_confidence?: number;
}

export const StoredTriageSchema = SchemaFactory.createForClass(StoredTriage);
StoredTriageSchema.index({ trace_id: 1, attempt_number: 1 });
StoredTriageSchema.index({ batch_id: 1, timestamp: 1 });

export type IssueDoc = HydratedDocument<StoredIssue>;

@Schema({ collection: 'traces.issues' })
export class StoredIssue {
  @Prop({ type: String, required: true })
  trace_id!: string;

  @Prop({ type: String, index: true })
  batch_id?: string;

  @Prop({ type: Object })
  student_meta?: Record<string, unknown>;

  @Prop({ type: Date, required: true })
  created_at!: Date;

  @Prop({ type: Object })
  request!: Record<string, unknown>;

  @Prop({ type: Object })
  response!: Record<string, unknown>;

  /** Sequential pipeline live status — mirrored from response for fast queries */
  @Prop({ type: Boolean })
  paused?: boolean;

  @Prop({ type: String })
  awaiting_service?: string;
}

export const StoredIssueSchema = SchemaFactory.createForClass(StoredIssue);
StoredIssueSchema.index({ created_at: -1 });
StoredIssueSchema.index({ batch_id: 1, created_at: -1 });
