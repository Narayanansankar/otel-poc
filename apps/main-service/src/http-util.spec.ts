import { applyFix } from './http-util';

describe('applyFix', () => {
  it('only changes amount and leaves every other field intact', () => {
    const payload = { amount: -25, cardNumber: '4111111111111112' };
    const next = applyFix(payload, {
      field: 'amount',
      rule: 'use Math.abs(amount) if negative',
    });
    expect(next.amount).toBe(25);
    expect(next.cardNumber).toBe(payload.cardNumber);
    expect(Object.keys(next)).toEqual(Object.keys(payload));
  });
});
