import { Body, Controller, Get, Headers, HttpException, Inject, Post } from '@nestjs/common';
import { extractTraceId } from '@otel-poc/contracts';
import { ChargeDto } from './charge.dto';
import { PaymentService } from './payment.service';

@Controller()
export class PaymentController {
  constructor(@Inject(PaymentService) private readonly payments: PaymentService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Get('ledger')
  ledger() {
    return this.payments.listLedger();
  }

  @Post('charge')
  async charge(
    @Body() body: ChargeDto,
    @Headers('traceparent') traceparent?: string,
  ) {
    const result = await this.payments.charge(body.amount, body.cardNumber, extractTraceId(traceparent));
    if (!result.ok) {
      throw new HttpException(
        { ok: false, error: result.error, message: result.message },
        result.status,
      );
    }
    return result;
  }
}
