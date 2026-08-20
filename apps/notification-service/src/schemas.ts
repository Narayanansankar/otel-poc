import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type OutboxDocument = HydratedDocument<Outbox>;

@Schema({ collection: 'notifications.outbox' })
export class Outbox {
  @Prop({ type: String, required: true })
  channel!: string;

  @Prop({ type: String, required: true })
  recipient!: string;

  @Prop({ type: String, required: true })
  outcome!: 'sent' | 'deferred' | 'failed';

  @Prop({ type: String })
  messageId?: string;

  @Prop({ type: String })
  error?: string;

  @Prop({ type: String })
  trace_id?: string;

  @Prop({ type: Date, required: true })
  created_at!: Date;
}

export const OutboxSchema = SchemaFactory.createForClass(Outbox);
OutboxSchema.index({ trace_id: 1 });
