import type {
  FailedStep,
  TriageConfig,
  TriageDecision,
} from './types';

export const ATTEMPT_CAP_DEFAULT = 3;
export const RETRY_DELAY_SECONDS_DEFAULT = 5;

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
  cfg: TriageConfig = {
    attemptCap: ATTEMPT_CAP_DEFAULT,
    retryDelaySeconds: RETRY_DELAY_SECONDS_DEFAULT,
  },
): TriageDecision {
  const { status_code, error_message = '' } = failedStep;

  // ── Checked FIRST, before the attempt cap, before anything else ──────────────
  // A restricted/forbidden/access-denied response means the call was actively
  // refused at the access-control layer. Retrying doesn't just fail again — it
  // can escalate the block (deeper rate-limit bans, the caller flagged for abuse).
  // This must stop on attempt 1, not after "trying a few times first."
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
  if (TRANSIENT_PATTERNS.some((p) => p.test(error_message)) || status_code === 503) {
    return {
      action: 'RETRY_AS_IS',
      delaySeconds: cfg.retryDelaySeconds,
      reason: `content matched a transient pattern: "${error_message}"`,
      matched_pattern:
        firstMatchingPattern(TRANSIENT_PATTERNS, error_message) ?? 'status_code=503',
    };
  }

  // Fixable — content names a specific, narrow, correctable field.
  const fixable = FIXABLE_INPUT_PATTERNS.find((f) => f.match.test(error_message));
  if (fixable && status_code === 400) {
    return {
      action: 'RETRY_WITH_FIX',
      fix: { field: fixable.field, rule: fixable.rule },
      reason: `content named a fixable field: "${error_message}"`,
      matched_pattern: fixable.match.source,
    };
  }

  // A 402/409/404-style rejection with no restricted/transient/fixable signal is
  // genuinely ambiguous — a card decline or a real stock shortage, not something
  // this function can resolve on its own. Escalate rather than guess.
  if (status_code === 402 || status_code === 409 || status_code === 404) {
    return {
      action: 'ESCALATE_TO_HUMAN',
      reason: `no recognizable resolution pattern in: "${error_message}"`,
      matched_pattern: null,
    };
  }

  // Anything unrecognized must not silently retry forever — escalate, don't guess.
  return {
    action: 'ESCALATE_TO_HUMAN',
    reason: `unrecognized error shape: "${error_message}"`,
    matched_pattern: null,
  };
}
