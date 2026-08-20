import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type InboxDocument = HydratedDocument<InboxMessage>;

@Schema({ collection: 'notifications.inbox' })
export class InboxMessage {
  @Prop({ type: String, required: true })
  from!: string;

  @Prop({ type: String, required: true })
  to!: string;

  @Prop({ type: String })
  subject?: string;

  @Prop({ type: String, required: true })
  raw!: string;

  @Prop({ type: Date, required: true })
  received_at!: Date;
}

export const InboxMessageSchema = SchemaFactory.createForClass(InboxMessage);
