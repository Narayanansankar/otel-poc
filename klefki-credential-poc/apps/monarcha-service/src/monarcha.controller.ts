import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { MonarchaService } from './monarcha.service';

@Controller()
export class MonarchaController {
  constructor(@Inject(MonarchaService) private readonly monarcha: MonarchaService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Post('credential/create')
  create(
    @Body()
    body: {
      credentialTemplateId?: string;
      holderEmail?: string;
      mintVc?: boolean;
      amount?: number;
    },
  ) {
    return this.monarcha.create(body);
  }
}
