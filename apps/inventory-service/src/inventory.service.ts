import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Reservation, ReservationDocument, Stock, StockDocument } from './schemas';

export const SEED_STOCK: { sku: string; on_hand: number }[] = [
  { sku: 'sku-classic-tee', on_hand: 3 },
  { sku: 'sku-limited-hoodie', on_hand: 0 },
  { sku: 'sku-mug', on_hand: 50 },
];

@Injectable()
export class InventoryService implements OnModuleInit {
  constructor(
    @InjectModel(Stock.name) private readonly stockModel: Model<StockDocument>,
    @InjectModel(Reservation.name)
    private readonly reservationModel: Model<ReservationDocument>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.stockModel.syncIndexes();
    await this.ensureSeed();
  }

  async ensureSeed(): Promise<void> {
    for (const row of SEED_STOCK) {
      await this.stockModel.updateOne(
        { sku: row.sku },
        { $setOnInsert: row },
        { upsert: true },
      );
    }
  }

  async reseed(): Promise<{ ok: true; stock: Stock[] }> {
    await this.stockModel.deleteMany({});
    await this.reservationModel.deleteMany({});
    await this.stockModel.insertMany(SEED_STOCK);
    return { ok: true, stock: await this.listStock() };
  }

  async listStock(): Promise<Stock[]> {
    return this.stockModel.find().sort({ sku: 1 }).lean();
  }

  async reserve(
    sku: string,
    quantity: number,
    traceId?: string,
  ): Promise<
    | { ok: true; reservationId: string; remaining: number }
    | { ok: false; error: string; message: string; available?: number; status: number }
  > {
    const updated = await this.stockModel.findOneAndUpdate(
      { sku, on_hand: { $gte: quantity } },
      { $inc: { on_hand: -quantity } },
      { new: true },
    );

    if (!updated) {
      const existing = await this.stockModel.findOne({ sku }).lean();
      if (!existing) {
        return {
          ok: false,
          error: 'SKU_NOT_FOUND',
          message: `no catalogue entry exists for ${sku}`,
          status: 404,
        };
      }
      return {
        ok: false,
        error: 'INSUFFICIENT_STOCK',
        message: `only ${existing.on_hand} units on hand for ${sku}, ${quantity} requested`,
        available: existing.on_hand,
        status: 409,
      };
    }

    const reservation = await this.reservationModel.create({
      sku,
      quantity,
      trace_id: traceId,
      created_at: new Date(),
    });

    return {
      ok: true,
      reservationId: String(reservation._id),
      remaining: updated.on_hand,
    };
  }
}
