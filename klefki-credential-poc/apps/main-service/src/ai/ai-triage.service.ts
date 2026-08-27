import { Injectable, Logger } from '@nestjs/common';
import {
  triageRuntime,
  type FailedStep,
  type TriageAction,
  type TriageDecision,
  type TriageFix,
} from '@klefki-poc/contracts';
import { chatComplete, isAiConfigured } from './ai-client';

interface GroqTriageJson {
  action?: string;
  reason?: string;
  confidence?: number;
  root_cause?: string;
  operator_guidance?: string;
  predicted_resolution?: string;
  fix_field?: string;
  fix_rule?: string;
}

const ACTIONS: TriageAction[] = [
  'RETRY_AS_IS',
  'RETRY_WITH_FIX',
  'ESCALATE_TO_HUMAN',
  'ABORT',
];

const SYSTEM_PROMPT = `You are the triage engine for Klefki credential issuance.
You MUST choose the next action. There is no regex/if-else classifier — you decide.

Pipeline (in order): template-service → monarcha-service → notify-service → onchain-service.

Allowed actions (use these exact strings):
- ABORT — access-control refusal. Restricted/forbidden/unauthorized/blocked/revoked wallet or HTTP 403. Retrying can make the block worse. Rate-limit 429 is NOT abort.
- RETRY_AS_IS — transient failure: timeout, unavailable, congestion, "try again", rate limited, HTTP 429 or 503, chain temporarily down. Same request, short delay.
- RETRY_WITH_FIX — the error is a bad input we can correct. The only supported fix is amount: use Math.abs(amount) when the message mentions amount (often HTTP 400 / negative amount).
- ESCALATE_TO_HUMAN — business rejection we cannot auto-fix (HTTP 402 declined, 409 conflict, 404 missing, 410 retired template), unknown errors, crashed/unreachable process (ECONNREFUSED/ECONNRESET), or you are not confident.

Rules:
- Prefer ABORT over retry for true access denial.
- Prefer RETRY_AS_IS over escalate for 429 and 503 and timeout/congestion wording.
- Never invent a fix other than amount / Math.abs.
- If attempt_number is already at or above attempt_cap, you must ESCALATE_TO_HUMAN.

Respond ONLY with JSON:
{
  "action": "ABORT" | "RETRY_AS_IS" | "RETRY_WITH_FIX" | "ESCALATE_TO_HUMAN",
  "reason": "<short why>",
  "confidence": <0.0-1.0>,
  "root_cause": "<one sentence>",
  "operator_guidance": "<what an on-call should check>",
  "predicted_resolution": "<likely outcome>",
  "fix_field": "amount" | null,
  "fix_rule": "use Math.abs(amount) if negative" | null
}`;

function parseJsonObject(raw: string): GroqTriageJson {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as GroqTriageJson;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as GroqTriageJson;
    }
    throw new Error('Groq response was not JSON');
  }
}

function normalizeAction(raw: string | undefined): TriageAction | null {
  if (!raw) return null;
  const key = raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
  const table: Array<[string, TriageAction]> = [
    ['ABORT', 'ABORT'],
    ['RETRY_AS_IS', 'RETRY_AS_IS'],
    ['RETRY_AS_IS', 'RETRY_AS_IS'],
    ['RETRY_AS_IS', 'RETRY_AS_IS'],
    ['RETRY_WITH_FIX', 'RETRY_WITH_FIX'],
    ['RETRY_WITH_FIX', 'RETRY_WITH_FIX'],
    ['RETRY_WITH_FIX', 'RETRY_WITH_FIX'],
    ['ESCALATE_TO_HUMAN', 'ESCALATE_TO_HUMAN'],
    ['ESCALATE_TO_HUMAN', 'ESCALATE_TO_HUMAN'],
    ['ESCALATE', 'ESCALATE_TO_HUMAN'],
  ];
  const hit = table.find(([alias]) => alias === key);
  const mapped = hit?.[1];
  return mapped && ACTIONS.includes(mapped) ? mapped : null;
}

@Injectable()
export class AiTriageService {
  private readonly log = new Logger(AiTriageService.name);

  /**
   * Groq chooses retry / abort / escalate. Regex triage is not used on this path.
   * Attempt cap is a hard stop so a looping RETRY cannot run forever.
   */
  async decide(failedStep: FailedStep, attemptNumber: number): Promise<TriageDecision> {
    const cap = triageRuntime.attemptCap;
    const retryDelay = triageRuntime.retryDelaySeconds;

    if (attemptNumber >= cap) {
      return {
        action: 'ESCALATE_TO_HUMAN',
        reason: `${failedStep.service} still failing after ${attemptNumber} attempts (HTTP ${failedStep.status_code ?? '?'}): ${failedStep.error_message}. Stopped retrying at the cap — a human must check the chain RPC.`,
        matched_pattern: 'attempt_cap',
      };
    }

    if (!isAiConfigured()) {
      this.log.error('GROQ_API_KEY is not set — cannot triage without the model');
      return {
        action: 'ESCALATE_TO_HUMAN',
        reason: 'no AI key configured — set GROQ_API_KEY in klefki-credential-poc/.env and restart main-service',
        matched_pattern: 'ai_not_configured',
      };
    }

    const userPrompt = `A downstream call failed during credential issuance.

Service: ${failedStep.service}
HTTP status: ${failedStep.status_code ?? 'none'}
Error: ${failedStep.error_message}
Attempt number: ${attemptNumber}
Attempt cap: ${cap}

Choose the action.`;

    try {
      const response = await chatComplete(
        [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        { json: true, maxTokens: 450, timeoutMs: 15000, mini: false },
      );

      if (!response) {
        const code = failedStep.status_code;
        const transient = code === 429 || code === 503;
        return {
          action: transient ? 'RETRY_AS_IS' : 'ESCALATE_TO_HUMAN',
          reason: transient
            ? `Groq unreachable; ${code} timeout/rate-limit is treated as retry so mint can succeed on the next hop`
            : 'Groq unreachable — escalating because this error is not a known transient RPC failure',
          delaySeconds: transient ? retryDelay : undefined,
          matched_pattern: 'groq_unavailable',
        };
      }

      const parsed = parseJsonObject(response.content);
      const action = normalizeAction(parsed.action);
      if (!action) {
        return {
          action: 'ESCALATE_TO_HUMAN',
          reason: `Groq returned unknown action "${parsed.action ?? ''}"`,
          matched_pattern: 'ai_invalid_action',
          ai_explanation: response.content.slice(0, 500),
        };
      }

      const fix: TriageFix | undefined =
        action === 'RETRY_WITH_FIX'
          ? {
              field: parsed.fix_field === 'amount' ? 'amount' : 'amount',
              rule: parsed.fix_rule || 'use Math.abs(amount) if negative',
            }
          : undefined;

      const explanation = [
        parsed.root_cause && `Root cause: ${parsed.root_cause}`,
        parsed.operator_guidance && `Action: ${parsed.operator_guidance}`,
        parsed.predicted_resolution && `Expected: ${parsed.predicted_resolution}`,
        `[${response.provider}/${response.model}]`,
      ]
        .filter(Boolean)
        .join(' | ');

      this.log.log(`Groq triage ${failedStep.service} attempt ${attemptNumber} → ${action}`);

      return {
        action,
        reason: parsed.reason || explanation || `Groq chose ${action}`,
        immediate: action === 'ABORT',
        delaySeconds: action === 'RETRY_AS_IS' ? retryDelay : undefined,
        fix,
        matched_pattern: 'groq',
        ai_explanation: explanation,
        ai_confidence: parsed.confidence,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.log.warn(`Groq triage failed: ${msg}`);
      return {
        action: 'ESCALATE_TO_HUMAN',
        reason: `Groq triage error: ${msg}`,
        matched_pattern: 'ai_error',
      };
    }
  }
}
