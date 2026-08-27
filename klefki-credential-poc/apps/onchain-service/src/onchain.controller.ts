import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { OnchainService } from './onchain.service';

@Controller()
export class OnchainController {
  constructor(@Inject(OnchainService) private readonly onchain: OnchainService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Post('admin/reset')
  reset() {
    return this.onchain.reset();
  }

  @Post('wallet/mint')
  mint(@Body() body: { orderId?: string; walletAddress?: string }) {
    return this.onchain.mint(body.orderId ?? '', body.walletAddress ?? '');
  }
}
