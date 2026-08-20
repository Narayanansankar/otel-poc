export type ServiceName =
  | 'inventory-service'
  | 'payment-service'
  | 'notification-service'
  | 'chain-service'
  | 'chain-rpc-node'
  | 'main-service';

export type TriageAction =
  | 'RETRY_AS_IS'
  | 'RETRY_WITH_FIX'
  | 'ESCALATE_TO_HUMAN'
  | 'ABORT';

export interface SpanRecord {
  trace_id: string;
  span_id: string;
  service: ServiceName;
  endpoint: string;
  status_code: number;
  duration_ms: number;
  error_message?: string;
  timestamp: string;
}

export interface TriageLogRecord {
  trace_id: string;
  service: ServiceName;
  attempt_number: number;
  action: TriageAction;
  reason: string;
  matched_pattern: string | null;
  error_message: string;
  timestamp: string;
}

export interface CheckoutRequest {
  sku: string;
  quantity: number;
  amount: number;
  cardNumber: string;
  notifyChannel: string;
  recipient: string;
  orderId: string;
  walletAddress: string;
}

export interface FailedStep {
  service: ServiceName;
  status_code?: number;
  error_message: string;
}

export interface TriageFix {
  field: string;
  rule: string;
}

export interface TriageConfig {
  attemptCap: number;
  retryDelaySeconds: number;
}

export interface TriageDecision {
  action: TriageAction;
  reason: string;
  immediate?: boolean;
  delaySeconds?: number;
  fix?: TriageFix;
  matched_pattern: string | null;
}

export interface StepResult {
  service: ServiceName;
  ok: boolean;
  attempts: number;
  data?: unknown;
  status_code?: number;
  error_message?: string;
  finalDecision?: TriageAction;
}

export interface CheckoutResponse {
  traceId: string;
  steps: StepResult[];
  spans: SpanRecord[];
  triage_decisions: TriageLogRecord[];
  in_progress?: boolean;
  current_step?: ServiceName | 'starting' | 'done';
  accepted?: boolean;
  paused?: boolean;
  pause_kind?: 'outage' | 'halt';
  awaiting_service?: ServiceName;
  paused_for?: string;
}

export interface TraceDetail {
  spans: SpanRecord[];
  triage_decisions: TriageLogRecord[];
}

export const DEFAULT_CHECKOUT: CheckoutRequest = {
  sku: 'sku-classic-tee',
  quantity: 1,
  amount: 25.0,
  cardNumber: '4111111111111111',
  notifyChannel: 'email',
  recipient: 'customer@example.com',
  orderId: 'ord_123',
  walletAddress: '0x000000000000000000000000000000000000dEaD',
};

/** Luhn-valid Visa test PAN (check digit 1, odd — that is valid). */
export const APPROVED_CARD = '4111111111111111';
/** Luhn-valid PAN the simulated issuer declines. */
export const DECLINED_CARD = '4000000000000002';
export const VALID_WALLET = '0x000000000000000000000000000000000000dEaD';
