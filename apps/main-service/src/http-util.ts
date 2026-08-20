import { AxiosError } from 'axios';
import type { TriageFix } from '@otel-poc/contracts';

export function buildErrorMessage(err: unknown): string {
  const ax = err as AxiosError<{ error?: string; message?: string }>;
  const raw = ax.response?.data as unknown;
  if (raw && typeof raw === 'object') {
    const data = raw as { error?: string; message?: string };
    const joined = [data.error, data.message].filter(Boolean).join(' — ');
    if (joined) return joined;
    try {
      return JSON.stringify(data);
    } catch {
      return ax.message;
    }
  }
  if (typeof raw === 'string' && raw.length > 0) return raw;
  return ax.message || (err instanceof Error ? err.message : String(err));
}

export function applyFix<T extends { amount: number; cardNumber: string }>(
  payload: T,
  fix?: TriageFix,
): T {
  if (!fix) return payload;
  if (fix.field === 'amount') {
    return { ...payload, amount: Math.abs(payload.amount) };
  }
  return payload;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
