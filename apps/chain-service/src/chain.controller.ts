import { Body, Controller, Get, Headers, HttpException, Inject, Post } from '@nestjs/common';
import { ChainService } from './chain.service';
import { MintDto } from './mint.dto';

@Controller()
export class ChainController {
  constructor(@Inject(ChainService) private readonly chain: ChainService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Post('mint')
  async mint(
    @Body() body: MintDto,
    @Headers('traceparent') traceparent?: string,
  ) {
    const result = await this.chain.mint(body.orderId, body.walletAddress, traceparent);
    if (!result.ok) {
      throw new HttpException({ ok: false, error: result.error }, result.status);
    }
    return result;
  }
}
