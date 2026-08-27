import { applyAmountFix } from './http-util';
import type { TriageFix } from '@klefki-poc/contracts';

describe('applyAmountFix', () => {
  it('only changes amount when the fix names that field', () => {
    expect(applyAmountFix(-25, { field: 'amount', rule: 'use Math.abs(amount) if negative' })).toBe(
      25,
    );
  });

  it('leaves amount unchanged for any other field', () => {
    const fix: TriageFix = { field: 'holderEmail', rule: 'noop' };
    expect(applyAmountFix(-25, fix)).toBe(-25);
  });
});
