import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type StockDocument = HydratedDocument<Stock>;

@Schema({ collection: 'inventory.stock' })
export class Stock {
  @Prop({ type: String, required: true, unique: true })
  sku!: string;

  @Prop({ type: Number, required: true })
  on_hand!: number;
}

export const StockSchema = SchemaFactory.createForClass(Stock);

export type ReservationDocument = HydratedDocument<Reservation>;

@Schema({ collection: 'inventory.reservations' })
export class Reservation {
  @Prop({ type: String, required: true })
  sku!: string;

  @Prop({ type: Number, required: true })
  quantity!: number;

  @Prop({ type: String })
  trace_id?: string;

  @Prop({ type: Date, required: true })
  created_at!: Date;
}

export const ReservationSchema = SchemaFactory.createForClass(Reservation);
ReservationSchema.index({ trace_id: 1 });
