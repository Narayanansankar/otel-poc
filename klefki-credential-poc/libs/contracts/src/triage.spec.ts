import { triage } from './triage';
import type { FailedStep } from './types';

describe('triage (pure function)', () => {
  const step = (over: Partial<FailedStep>): FailedStep => ({
    service: 'onchain-service',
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
      { attemptCap: 3, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('ABORT');
    expect(d.immediate).toBe(true);
  });

  it('ABORTs on 403 with unremarkable text', () => {
    const d = triage(step({ status_code: 403, error_message: 'nope' }), 1, {
      attemptCap: 3,
      retryDelaySeconds: 0.05,
    });
    expect(d.action).toBe('ABORT');
    expect(d.immediate).toBe(true);
  });

  it('restricted check fires on attempt 1 even when cap is 1', () => {
    const d = triage(
      step({ status_code: 403, error_message: 'access denied by provider' }),
      1,
      { attemptCap: 1, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('ABORT');
  });

  it('restricted check still ABORTs when cap is 10', () => {
    const d = triage(
      step({ status_code: 403, error_message: 'request denied by provider' }),
      1,
      { attemptCap: 10, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('ABORT');
  });

  it('retries 429 rate-limit as transient, never ABORT', () => {
    const d = triage(
      step({
        status_code: 429,
        error_message: 'rate limited by RPC provider — too many requests, try again later',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('RETRY_AS_IS');
  });

  it('retries chain-down as transient under the cap', () => {
    const d = triage(
      step({
        status_code: 503,
        error_message: 'chain RPC is down — upstream node unreachable',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('RETRY_AS_IS');
  });

  it('escalates chain-down at the attempt cap, not ABORT', () => {
    const d = triage(
      step({
        status_code: 503,
        error_message: 'chain RPC is down — upstream node unreachable',
      }),
      3,
      { attemptCap: 3, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
    expect(d.reason).toContain('attempt cap reached');
  });

  it('RETRY_WITH_FIX only names amount', () => {
    const d = triage(
      step({
        service: 'monarcha-service',
        status_code: 400,
        error_message: 'INVALID_AMOUNT | amount must be a positive issuance fee; amount is invalid',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('RETRY_WITH_FIX');
    expect(d.fix?.field).toBe('amount');
  });

  it('escalates 402 Monarcha decline', () => {
    const d = triage(
      step({
        service: 'monarcha-service',
        status_code: 402,
        error_message: 'CREDENTIAL_CREATE_DECLINED | issuer policy declined this credential create request',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
  });

  it('escalates 409 template not issuable', () => {
    const d = triage(
      step({
        service: 'template-service',
        status_code: 409,
        error_message: 'TEMPLATE_NOT_ISSUABLE | credential template is retired and cannot be issued',
      }),
      1,
      { attemptCap: 3, retryDelaySeconds: 0.05 },
    );
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
  });

  it('escalates unrecognized shapes', () => {
    const d = triage(step({ status_code: 418, error_message: 'I am a teapot' }), 1, {
      attemptCap: 3,
      retryDelaySeconds: 0.05,
    });
    expect(d.action).toBe('ESCALATE_TO_HUMAN');
  });
});
