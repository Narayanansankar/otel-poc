import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LedgerDocument = HydratedDocument<LedgerEntry>;

@Schema({ collection: 'payments.ledger' })
export class LedgerEntry {
  @Prop({ type: String, required: true })
  transactionId!: string;

  @Prop({ type: Number, required: true })
  amount!: number;

  @Prop({ type: String, required: true })
  card_last4!: string;

  @Prop({ type: String, required: true })
  outcome!: 'approved' | 'declined' | 'invalid';

  @Prop({ type: String })
  reason?: string;

  @Prop({ type: String })
  trace_id?: string;

  @Prop({ type: Date, required: true })
  created_at!: Date;
}

export const LedgerEntrySchema = SchemaFactory.createForClass(LedgerEntry);
LedgerEntrySchema.index({ created_at: -1 });
LedgerEntrySchema.index({ trace_id: 1 });
