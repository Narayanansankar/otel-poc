import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type { ServiceName, TriageAction } from '@otel-poc/contracts';

export type SpanDoc = HydratedDocument<StoredSpan>;

@Schema({ collection: 'traces.spans' })
export class StoredSpan {
  @Prop({ type: String, required: true })
  trace_id!: string;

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

export type TriageDoc = HydratedDocument<StoredTriage>;

@Schema({ collection: 'traces.triage_log' })
export class StoredTriage {
  @Prop({ type: String, required: true })
  trace_id!: string;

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
}

export const StoredTriageSchema = SchemaFactory.createForClass(StoredTriage);
StoredTriageSchema.index({ trace_id: 1, attempt_number: 1 });

export type CheckoutDoc = HydratedDocument<StoredCheckout>;

@Schema({ collection: 'traces.checkouts' })
export class StoredCheckout {
  @Prop({ type: String, required: true })
  trace_id!: string;

  @Prop({ type: Date, required: true })
  created_at!: Date;

  @Prop({ type: Object })
  request!: Record<string, unknown>;

  @Prop({ type: Object })
  response!: Record<string, unknown>;
}

export const StoredCheckoutSchema = SchemaFactory.createForClass(StoredCheckout);
StoredCheckoutSchema.index({ created_at: -1 });
