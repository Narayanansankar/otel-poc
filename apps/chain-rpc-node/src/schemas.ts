import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BlockDocument = HydratedDocument<Block>;

@Schema({ collection: 'chain.blocks' })
export class Block {
  @Prop({ type: Number, required: true })
  number!: number;

  @Prop({ type: String, required: true })
  hash!: string;

  @Prop({ type: Date, required: true })
  created_at!: Date;
}

export const BlockSchema = SchemaFactory.createForClass(Block);

export type ReceiptDocument = HydratedDocument<Receipt>;

@Schema({ collection: 'chain.receipts' })
export class Receipt {
  @Prop({ type: String, required: true })
  txHash!: string;

  @Prop({ type: String, required: true })
  orderId!: string;

  @Prop({ type: String, required: true })
  walletAddress!: string;

  @Prop({ type: Number, required: true })
  blockNumber!: number;

  @Prop({ type: String })
  trace_id?: string;

  @Prop({ type: Date, required: true })
  created_at!: Date;
}

export const ReceiptSchema = SchemaFactory.createForClass(Receipt);
ReceiptSchema.index({ trace_id: 1 });
