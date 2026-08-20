import { DECLINED_TEST_PAN, luhnValid } from './payment.service';

describe('Luhn checksum', () => {
  it('accepts the Visa test PAN whose check digit is odd', () => {
    expect(luhnValid('4111111111111111')).toBe(true);
  });

  it('accepts a Luhn-valid decline PAN whose check digit is even', () => {
    expect(luhnValid(DECLINED_TEST_PAN)).toBe(true);
    expect(DECLINED_TEST_PAN.endsWith('2')).toBe(true);
  });

  it('rejects a PAN that fails the checksum', () => {
    expect(luhnValid('4111111111111112')).toBe(false);
  });
});
