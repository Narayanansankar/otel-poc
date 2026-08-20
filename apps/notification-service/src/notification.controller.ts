import { Body, Controller, Get, Headers, HttpException, Inject, Post } from '@nestjs/common';
import { extractTraceId } from '@otel-poc/contracts';
import { NotifyDto } from './notify.dto';
import { NotificationService } from './notification.service';

@Controller()
export class NotificationController {
  constructor(
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  @Get('health')
  health(): { ok: true } {
    return { ok: true };
  }

  @Post('notify')
  async notify(
    @Body() body: NotifyDto,
    @Headers('traceparent') traceparent?: string,
  ) {
    const result = await this.notifications.notify(body.channel, body.recipient, extractTraceId(traceparent));
    if (!result.ok) {
      throw new HttpException(
        { ok: false, error: result.error, message: result.message },
        result.status,
      );
    }
    return result;
  }
}
