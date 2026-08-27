export type ServiceName =
  | 'template-service'
  | 'monarcha-service'
  | 'notify-service'
  | 'onchain-service'
  | 'main-service';

export type TriageAction =
  | 'RETRY_AS_IS'
  | 'RETRY_WITH_FIX'
  | 'ESCALATE_TO_HUMAN'
  | 'ABORT';

export interface SpanRecord {
  trace_id: string;
  batch_id?: string;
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
  batch_id?: string;
  service: ServiceName;
  attempt_number: number;
  action: TriageAction;
  reason: string;
  matched_pattern: string | null;
  error_message: string;
  timestamp: string;
  /** Populated when an AI model was available to analyse the failure */
  ai_explanation?: string;
  ai_confidence?: number;
}

/**
 * Klefki POST /credential/issue body.
 * sku / quantity / amount exist so the fixable-input scenario can send amount: -25
 * without inventing a new field. sku and quantity are ignored. orderId is a
 * correlation id (credential/issue id), not an e-commerce order.
 */
export interface IssueRequest {
  batchId?: string;
  sku?: string;
  credentialTemplateId: string;
  quantity?: number;
  amount: number;
  holderEmail: string;
  notifyChannel: string;
  recipient: string;
  orderId: string;
  walletAddress: string;
  mintVc?: boolean;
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
  /** AI-generated root cause + operator guidance (populated when AI key is configured) */
  ai_explanation?: string;
  ai_confidence?: number;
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

export interface IssueResponse {
  traceId: string;
  steps: StepResult[];
  spans: SpanRecord[];
  triage_decisions: TriageLogRecord[];
  /** Sequential pipeline status — only populated for single-issue (not bulk) */
  in_progress?: boolean;
  paused?: boolean;
  pause_kind?: 'outage' | 'halt';
  awaiting_service?: ServiceName;
  paused_for?: string;
  current_step?: string;
}

export interface TraceDetail {
  spans: SpanRecord[];
  triage_decisions: TriageLogRecord[];
}

export const VALID_WALLET = '0x000000000000000000000000000000000000dEaD';

export const DEFAULT_ISSUE: IssueRequest = {
  sku: 'unused',
  credentialTemplateId: 'tmpl-classic-diploma',
  quantity: 1,
  amount: 25.0,
  holderEmail: 'customer@example.com',
  notifyChannel: 'email',
  recipient: 'customer@example.com',
  orderId: 'ord_123',
  walletAddress: VALID_WALLET,
  mintVc: false,
};

/**
 * Bulk Student Upload & AI Email Rectification Types
 */
export interface StudentUploadRecord {
  id?: string;
  studentName: string;
  dob?: string;
  age?: number | string;
  emailAddress: string;
  dept?: string;
  credentialTemplateId?: string;
  walletAddress?: string;
}

export interface EmailRectificationResult {
  originalEmail: string;
  rectifiedEmail: string;
  isRectified: boolean;
  confidence: number;
  changeReason?: string;
  suggestedDomain?: string;
}

export interface RectifiedStudentRecord extends StudentUploadRecord {
  rectifiedEmail: string;
  isRectified: boolean;
  confidence: number;
  changeReason?: string;
  selected?: boolean;
}

export interface BulkIssueRequest {
  batchId?: string;
  credentialTemplateId?: string;
  students: RectifiedStudentRecord[];
}

export interface BulkStudentResult {
  batchId: string;
  studentIndex: number;
  student: RectifiedStudentRecord;
  traceId: string;
  success: boolean;
  steps: StepResult[];
  error?: string;
}

export interface BulkIssueResponse {
  batchId: string;
  total: number;
  successful: number;
  failed: number;
  results: BulkStudentResult[];
}

