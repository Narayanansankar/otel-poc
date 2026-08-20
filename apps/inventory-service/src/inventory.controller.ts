import { Body, Controller, Get, Headers, HttpException, Inject, Post } from '@nestjs/common';
import { extractTraceId } from '@otel-poc/contracts';
import { InventoryService } from './inventory.service';
import { ReserveDto } from './reserve.dto';

@Controller()
export class InventoryController {
  constructor(@Inject(InventoryService) private readonly inventory: InventoryService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Get('stock')
  stock() {
    return this.inventory.listStock();
  }

  @Post('admin/seed')
  seed() {
    return this.inventory.reseed();
  }

  @Post('reserve')
  async reserve(
    @Body() body: ReserveDto,
    @Headers('traceparent') traceparent?: string,
  ) {
    const result = await this.inventory.reserve(body.sku, body.quantity, extractTraceId(traceparent));
    if (!result.ok) {
      throw new HttpException(
        {
          ok: false,
          error: result.error,
          message: result.message,
          available: result.available,
        },
        result.status,
      );
    }
    return result;
  }
}
