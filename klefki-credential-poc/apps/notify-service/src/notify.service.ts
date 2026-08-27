import { Injectable } from '@nestjs/common';
import { serviceFail } from '@klefki-poc/contracts';

/**
 * Klefki analog: sendEmail / sendPn after credential issue.
 */
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class NotifyService {
  private readonly firstFail = new Map<string, number>();

  reset(): { ok: true } {
    this.firstFail.clear();
    return { ok: true };
  }

  async notify(channel: string, recipient: string): Promise<{ ok: true; sentVia: string }> {
    // Realistic SMTP/Carrier latency
    await sleep(120 + Math.floor(Math.random() * 100));

    if (recipient === 'permanently-fails@test.local') {
      serviceFail(
        503,
        'CARRIER_UNAVAILABLE',
        'notification carrier temporarily unavailable — try again',
      );
    }
    if (recipient === 'always-fail@test.local') {
      const n = this.firstFail.get(recipient) ?? 0;
      this.firstFail.set(recipient, n + 1);
      if (n === 0) {
        serviceFail(
          503,
          'CARRIER_UNAVAILABLE',
          'notification carrier temporarily unavailable',
        );
      }
      return { ok: true, sentVia: channel || 'email' };
    }
    if (channel === 'sms') {
      if (Math.random() < 1 / 3) {
        serviceFail(
          503,
          'CARRIER_UNAVAILABLE',
          'notification carrier temporarily unavailable',
        );
      }
      return { ok: true, sentVia: 'sms' };
    }
    return { ok: true, sentVia: 'email' };
  }
}
