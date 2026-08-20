import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SMTPServer } from 'smtp-server';
import type { SMTPServerSession } from 'smtp-server';
import { InboxDocument, InboxMessage } from './schemas';

class SmtpReject extends Error {
  responseCode: number;
  constructor(code: number, message: string) {
    super(message);
    this.responseCode = code;
  }
}

@Injectable()
export class SmtpSinkService implements OnModuleInit, OnModuleDestroy {
  private server: SMTPServer | null = null;
  private readonly greylist = new Set<string>();

  constructor(
    @InjectModel(InboxMessage.name)
    private readonly inbox: Model<InboxDocument>,
  ) {}

  async onModuleInit(): Promise<void> {
    this.server = new SMTPServer({
      authOptional: true,
      disabledCommands: ['STARTTLS', 'AUTH'],
      onRcptTo: (address, session: SMTPServerSession, callback) => {
        try {
          this.evaluateRecipient(address.address, session);
          callback();
        } catch (err) {
          callback(err as Error);
        }
      },
      onData: (stream, session, callback) => {
        const chunks: Buffer[] = [];
        stream.on('data', (c: Buffer) => chunks.push(c));
        stream.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          const to =
            session.envelope.rcptTo.map((a) => a.address).join(',') || 'unknown';
          const from = session.envelope.mailFrom
            ? session.envelope.mailFrom.address
            : 'unknown';
          const subjectMatch = raw.match(/^Subject:\s*(.*)$/im);
          void this.inbox
            .create({
              from,
              to,
              subject: subjectMatch?.[1],
              raw,
              received_at: new Date(),
            })
            .then(() => callback())
            .catch((err: Error) => callback(err));
        });
      },
    });

    const port = Number(process.env.SMTP_PORT ?? 2525);
    await new Promise<void>((resolve, reject) => {
      this.server!.listen(port, '127.0.0.1', () => resolve());
      this.server!.on('error', reject);
    });
    console.log(`smtp-sink SMTP listening on ${port}`);
  }

  onModuleDestroy(): void {
    this.server?.close();
  }

  private evaluateRecipient(to: string, session: SMTPServerSession): void {
    const mailbox = to.toLowerCase();
    if (mailbox === 'permanently-fails@test.local') {
      throw new SmtpReject(
        450,
        'mailbox temporarily unavailable — mail server busy, retry later',
      );
    }
    if (mailbox === 'always-fail@test.local') {
      const from = session.envelope.mailFrom
        ? session.envelope.mailFrom.address
        : '';
      const ip = session.remoteAddress ?? '127.0.0.1';
      const triplet = `${ip}|${from}|${mailbox}`;
      if (!this.greylist.has(triplet)) {
        this.greylist.add(triplet);
        throw new SmtpReject(
          450,
          'Requested action aborted: temporarily deferred (greylisting), please try again later',
        );
      }
    }
  }

  async listInbox() {
    return this.inbox.find().sort({ received_at: -1 }).limit(50).lean();
  }

  resetGreylist(): { ok: true; cleared: number } {
    const cleared = this.greylist.size;
    this.greylist.clear();
    return { ok: true, cleared };
  }
}
