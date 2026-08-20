import { randomUUID } from 'crypto';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LedgerDocument, LedgerEntry } from './schemas';

/** Luhn-valid Visa that the issuer will honour. Check digit is odd (1) — that is allowed. */
export const APPROVED_TEST_PAN = '4111111111111111';

/** Luhn-valid PAN the simulated issuer always declines (insufficient funds, code 51). */
export const DECLINED_TEST_PAN = '4000000000000002';

export function digitsOnly(cardNumber: string): string {
  return cardNumber.replace(/\D/g, '');
}

/** ISO/IEC 7812 Luhn checksum. The last digit is a check digit, even or odd. */
export function luhnValid(cardNumber: string): boolean {
  const digits = digitsOnly(cardNumber);
  if (digits.length < 12 || digits.length > 19) return false;
  let sum = 0;
  let doubleIt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (doubleIt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    doubleIt = !doubleIt;
  }
  return sum % 10 === 0;
}

@Injectable()
export class PaymentService implements OnModuleInit {
  constructor(
    @InjectModel(LedgerEntry.name)
    private readonly ledger: Model<LedgerDocument>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ledger.syncIndexes();
  }

  async listLedger(): Promise<LedgerEntry[]> {
    return this.ledger.find().sort({ created_at: -1 }).limit(50).lean();
  }

  last4(cardNumber: string): string {
    const digits = digitsOnly(cardNumber);
    return digits.slice(-4);
  }

  async charge(amount: number, cardNumber: string, traceId?: string): Promise<{
    ok: true;
    transactionId: string;
  } | {
    ok: false;
    error: string;
    message: string;
    status: number;
  }> {
    if (amount <= 0) {
      await this.ledger.create({
        transactionId: randomUUID(),
        amount,
        card_last4: this.last4(cardNumber),
        outcome: 'invalid',
        reason: 'INVALID_AMOUNT',
        trace_id: traceId,
        created_at: new Date(),
      });
      return {
        ok: false,
        error: 'INVALID_AMOUNT',
        message: `amount must be greater than zero; received ${amount}`,
        status: 400,
      };
    }

    const pan = digitsOnly(cardNumber);
    const transactionId = randomUUID();

    if (!luhnValid(pan)) {
      await this.ledger.create({
        transactionId,
        amount,
        card_last4: this.last4(cardNumber),
        outcome: 'invalid',
        reason: 'INVALID_CARD',
        trace_id: traceId,
        created_at: new Date(),
      });
      return {
        ok: false,
        error: 'INVALID_CARD',
        message: 'card number failed Luhn checksum',
        status: 400,
      };
    }

    if (pan === DECLINED_TEST_PAN) {
      await this.ledger.create({
        transactionId,
        amount,
        card_last4: this.last4(cardNumber),
        outcome: 'declined',
        reason: 'CARD_DECLINED',
        trace_id: traceId,
        created_at: new Date(),
      });
      return {
        ok: false,
        error: 'CARD_DECLINED',
        message: 'issuer declined the charge (do not honour, code 51)',
        status: 402,
      };
    }

    await this.ledger.create({
      transactionId,
      amount,
      card_last4: this.last4(cardNumber),
      outcome: 'approved',
      trace_id: traceId,
      created_at: new Date(),
    });
    return { ok: true, transactionId };
  }
}
