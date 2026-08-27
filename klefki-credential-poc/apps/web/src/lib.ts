import type { IssueRequest, IssueResponse } from '@klefki-poc/contracts';

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }

  if (!res.ok) {
    const errorMsg =
      (data as { message?: string | string[]; error?: string }).message ||
      (data as { error?: string }).error ||
      `HTTP ${res.status}: ${text || res.statusText || 'Server Error'}`;
    throw new Error(Array.isArray(errorMsg) ? errorMsg.join(', ') : String(errorMsg));
  }
  return data as T;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Issue one credential. Works with both APIs:
 * - fire-and-forget POST /credential/issue → poll GET /credential/:traceId
 * - legacy sync POST /credential/issue that already returns steps
 */
export async function issueCredential(req: IssueRequest): Promise<IssueResponse> {
  try {
    return await api<IssueResponse>('/credential/issue-sync', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  } catch {
    /* older main-service without issue-sync */
  }
  const started = await api<IssueResponse & { accepted?: boolean; traceId: string }>(
    '/credential/issue',
    { method: 'POST', body: JSON.stringify(req) },
  );

  if (Array.isArray(started.steps) && started.steps.length > 0 && started.in_progress !== true) {
    return started;
  }

  const traceId = started.traceId;
  if (!traceId) {
    throw new Error('issue did not return a traceId');
  }

  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const status = await api<IssueResponse>(`/credential/${traceId}`);
    if (status && status.in_progress !== true) {
      return { ...status, traceId };
    }
    await sleep(400);
  }
  throw new Error(`issue ${traceId} did not finish`);
}

export function formatTime(ts: string): string {
  try {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 });
  } catch {
    return ts;
  }
}
