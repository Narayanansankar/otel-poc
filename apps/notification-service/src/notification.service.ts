import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import nodemailer from 'nodemailer';
import { Outbox, OutboxDocument } from './schemas';

@Injectable()
export class NotificationService {
  private readonly transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? '127.0.0.1',
    port: Number(process.env.SMTP_PORT ?? 2525),
    secure: false,
    tls: { rejectUnauthorized: false },
  });

  constructor(
    @InjectModel(Outbox.name) private readonly outbox: Model<OutboxDocument>,
  ) {}

  async notify(channel: string, recipient: string, traceId?: string): Promise<{
    ok: true;
    sentVia: string;
    messageId: string;
  } | {
    ok: false;
    error: string;
    message: string;
    status: number;
  }> {
    if (channel === 'sms') {
      // Deliberately probabilistic — documented as the only non-deterministic path.
      if (Math.random() < 1 / 3) {
        await this.outbox.create({
          channel,
          recipient,
          outcome: 'failed',
          error: 'CARRIER_UNAVAILABLE',
          trace_id: traceId,
          created_at: new Date(),
        });
        return {
          ok: false,
          error: 'CARRIER_UNAVAILABLE',
          message: 'carrier gateway temporarily unavailable',
          status: 503,
        };
      }
      const messageId = `sms-${Date.now()}`;
      await this.outbox.create({
        channel,
        recipient,
        outcome: 'sent',
        messageId,
        trace_id: traceId,
        created_at: new Date(),
      });
      return { ok: true, sentVia: 'sms', messageId };
    }

    try {
      const info = await this.transporter.sendMail({
        from: 'orders@otel-poc.local',
        to: recipient,
        subject: 'Order confirmation',
        text: `Your order has been received. This is a real SMTP message to ${recipient}.`,
      });
      await this.outbox.create({
        channel: 'email',
        recipient,
        outcome: 'sent',
        messageId: info.messageId,
        trace_id: traceId,
        created_at: new Date(),
      });
      return { ok: true, sentVia: 'email', messageId: info.messageId };
    } catch (err) {
      const smtpErr = err as { response?: string; message?: string };
      const message = smtpErr.response ?? smtpErr.message ?? String(err);
      await this.outbox.create({
        channel: 'email',
        recipient,
        outcome: 'deferred',
        error: message,
        trace_id: traceId,
        created_at: new Date(),
      });
      return {
        ok: false,
        error: 'DELIVERY_DEFERRED',
        message,
        status: 503,
      };
    }
  }
}
