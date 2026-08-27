import type { FailedStep, TriageConfig, TriageDecision } from './types';

export const ATTEMPT_CAP_DEFAULT = 3;
export const RETRY_DELAY_SECONDS_DEFAULT = 0.05;

const env = typeof process !== 'undefined' && process?.env ? process.env : {};

/** Mutable so e2e can prove restricted-RPC ABORT is independent of the cap. */
export const triageRuntime: TriageConfig = {
  attemptCap: Number(env.ATTEMPT_CAP ?? ATTEMPT_CAP_DEFAULT),
  retryDelaySeconds: Number(
    env.RETRY_DELAY_SECONDS ?? RETRY_DELAY_SECONDS_DEFAULT,
  ),
};

export function setAttemptCap(n: number): void {
  triageRuntime.attemptCap = n;
}

export const RESTRICTED_PATTERNS: RegExp[] = [
  /restrict/i,
  /forbidden/i,
  /access denied/i,
  /not permitted/i,
  /unauthorized/i,
  /blocked/i,
  /banned/i,
  /revoked/i,
];

export const TRANSIENT_PATTERNS: RegExp[] = [
  /timeout/i,
  /timed out/i,
  /unavailable/i,
  /temporarily/i,
  /congest/i,
  /try again/i,
  /rate limited/i,
  /too many requests/i,
  /is down/i,
  /unreachable/i,
  /ECONNRESET/i,
  /ECONNREFUSED/i,
];

export const FIXABLE_INPUT_PATTERNS: { match: RegExp; field: string; rule: string }[] = [
  { match: /amount/i, field: 'amount', rule: 'use Math.abs(amount) if negative' },
];

function firstMatchingPattern(patterns: RegExp[], text: string): string | null {
  const hit = patterns.find((p) => p.test(text));
  return hit ? hit.source : null;
}

export function triage(
  failedStep: FailedStep,
  attemptCount: number,
  cfg: TriageConfig = triageRuntime,
): TriageDecision {
  const { status_code, error_message = '' } = failedStep;

  // ── Checked FIRST, before the attempt cap, before anything else ──────────────
  // A restricted/forbidden/access-denied response means the call was actively
  // refused at the access-control layer. Retrying doesn't just fail again — it
  // can escalate the block. Rate-limit (429 / "try again") is NOT this path.
  if (RESTRICTED_PATTERNS.some((p) => p.test(error_message)) || status_code === 403) {
    return {
      action: 'ABORT',
      reason: `access restricted — "${error_message}" — retrying will not help and may worsen the block`,
      immediate: true,
      matched_pattern:
        firstMatchingPattern(RESTRICTED_PATTERNS, error_message) ?? 'status_code=403',
    };
  }

  // ── Hard guardrail — no decision below this line may exceed the attempt cap ──
  if (attemptCount >= cfg.attemptCap) {
    return {
      action: 'ESCALATE_TO_HUMAN',
      reason: `attempt cap reached (${attemptCount})`,
      matched_pattern: null,
    };
  }

  // Transient — content says the failure is time-bound, not permanent.
  // Includes rate-limited RPC (429) and chain-down / congestion.
  if (
    TRANSIENT_PATTERNS.some((p) => p.test(error_message)) ||
    status_code === 503 ||
    status_code === 429
  ) {
    return {
      action: 'RETRY_AS_IS',
      delaySeconds: cfg.retryDelaySeconds,
      reason: `content matched a transient pattern: "${error_message}"`,
      matched_pattern:
        firstMatchingPattern(TRANSIENT_PATTERNS, error_message) ??
        (status_code === 429 ? 'status_code=429' : 'status_code=503'),
    };
  }

  const fixable = FIXABLE_INPUT_PATTERNS.find((f) => f.match.test(error_message));
  if (fixable && status_code === 400) {
    return {
      action: 'RETRY_WITH_FIX',
      fix: { field: fixable.field, rule: fixable.rule },
      reason: `content named a fixable field: "${error_message}"`,
      matched_pattern: fixable.match.source,
    };
  }

  if (status_code === 402 || status_code === 409 || status_code === 404) {
    return {
      action: 'ESCALATE_TO_HUMAN',
      reason: `no recognizable resolution pattern in: "${error_message}"`,
      matched_pattern: null,
    };
  }

  return {
    action: 'ESCALATE_TO_HUMAN',
    reason: `unrecognized error shape: "${error_message}"`,
    matched_pattern: null,
  };
}
