import type { TriageAction } from '@otel-poc/contracts';

export function actionLabel(action: TriageAction): string {
  switch (action) {
    case 'RETRY_AS_IS':
      return 'RETRY AS-IS';
    case 'RETRY_WITH_FIX':
      return 'RETRY WITH FIX';
    case 'ESCALATE_TO_HUMAN':
      return 'ESCALATE';
    case 'ABORT':
      return 'ABORT';
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export function actionClass(action: TriageAction): string {
  switch (action) {
    case 'RETRY_AS_IS':
      return 'retry';
    case 'RETRY_WITH_FIX':
      return 'fix';
    case 'ESCALATE_TO_HUMAN':
      return 'escalate';
    case 'ABORT':
      return 'abort';
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText);
  }
  return res.json() as Promise<T>;
}
