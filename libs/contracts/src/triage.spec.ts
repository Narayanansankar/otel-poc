import { triage } from './triage';
import type { FailedStep } from './types';

describe('triage (pure function)', () => {
  const step = (over: Partial<FailedStep>): FailedStep => ({
    service: 'chain-service',
    status_code: 500,
    error_message: 'something went wrong',
    ...over,
  });

  it('ABORTs on restricted text even when status is not 403', () => {
    const d = triage(
      step({
        status_code: 500,
        error_message: 'RPC endpoint access restricted for this API key',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 1 },
    );
    expect(d.action).toBe('ABORT');
    expect(d.immediate).toBe(true);
    expect(d.matched_pattern).toMatch(/restrict/i);
  });

  it('ABORTs on 403 with unremarkable text', () => {
    const d = triage(step({ status_code: 403, error_message: 'nope' }), 1, {
      attemptCap: 3,
      retryDelaySeconds: 1,
    });
    expect(d.action).toBe('ABORT');
    expect(d.immediate).toBe(true);
  });

  it('restricted check fires on attempt 1 even when cap is 1', () => {
    const d = triage(
      step({ status_code: 403, error_message: 'access denied by provider' }),
      1,
      { attemptCap: 1, retryDelaySeconds: 1 },
    );
    expect(d.action).toBe('ABORT');
    expect(d.immediate).toBe(true);
  });

  it('restricted check still ABORTs when cap is 10 and attempt is 1', () => {
    const d = triage(
      step({ status_code: 403, error_message: 'request denied by provider' }),
      1,
      { attemptCap: 10, retryDelaySeconds: 1 },
    );
    expect(d.action).toBe('ABORT');
  });

  it('escalates at exactly the attempt cap for otherwise transient errors', () => {
    const d = triage(
      step({
        status_code: 503,
        error_message: 'carrier gateway temporarily unavailable',
      }),
      3,
      { attemptCap: 3, retryDelaySeconds: 1 },
    );
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
    expect(d.reason).toContain('attempt cap reached');
  });

  it('retries transients when under the cap', () => {
    const d = triage(
      step({
        status_code: 503,
        error_message: 'upstream RPC node timeout — chain state unknown',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 5 },
    );
    expect(d.action).toBe('RETRY_AS_IS');
    expect(d.delaySeconds).toBe(5);
  });

  it('RETRY_WITH_FIX only ever names amount', () => {
    const d = triage(
      step({
        service: 'payment-service',
        status_code: 400,
        error_message: 'amount must be greater than zero; received -25',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 1 },
    );
    expect(d.action).toBe('RETRY_WITH_FIX');
    expect(d.fix?.field).toBe('amount');
    expect(d.fix && Object.keys(d.fix)).toEqual(['field', 'rule']);
  });

  it('does not treat a 400 without a named field as fixable', () => {
    const d = triage(
      step({
        status_code: 400,
        error_message: 'walletAddress is not a valid checksummed address',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 1 },
    );
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
  });

  it('escalates a 402 card decline with no pattern match', () => {
    const d = triage(
      step({
        service: 'payment-service',
        status_code: 402,
        error_message: 'issuer declined the charge (do not honour, code 51)',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 1 },
    );
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
    expect(d.reason).toContain('no recognizable resolution pattern');
  });

  it('escalates a 409 stock shortage with no pattern match', () => {
    const d = triage(
      step({
        service: 'inventory-service',
        status_code: 409,
        error_message: 'only 0 units on hand for sku-limited-hoodie, 1 requested',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 1 },
    );
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
  });

  it('escalates unrecognized shapes rather than retrying', () => {
    const d = triage(step({ status_code: 418, error_message: 'I am a teapot' }), 1, {
      attemptCap: 3,
      retryDelaySeconds: 1,
    });
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
    expect(d.reason).toContain('unrecognized error shape');
  });
});
