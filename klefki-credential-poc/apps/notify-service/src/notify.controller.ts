import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { NotifyService } from './notify.service';

@Controller()
export class NotifyController {
  constructor(@Inject(NotifyService) private readonly notify: NotifyService) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Post('admin/reset')
  reset() {
    return this.notify.reset();
  }

  @Post('notify')
  send(@Body() body: { channel?: string; recipient?: string }) {
    return this.notify.notify(body.channel ?? 'email', body.recipient ?? '');
  }
}
