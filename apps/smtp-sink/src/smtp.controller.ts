import { Controller, Get, Inject, Post } from '@nestjs/common';
import { SmtpSinkService } from './smtp.service';

@Controller()
export class SmtpController {
  constructor(@Inject(SmtpSinkService) private readonly smtp: SmtpSinkService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Get('inbox')
  inbox() {
    return this.smtp.listInbox();
  }

  @Post('admin/reset-greylist')
  reset() {
    return this.smtp.resetGreylist();
  }
}
