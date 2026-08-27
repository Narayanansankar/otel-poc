import { AxiosError } from 'axios';
import type { TriageFix } from '@klefki-poc/contracts';

export function buildErrorMessage(err: unknown): string {
  const ax = err as AxiosError<{ error?: string; detail?: string; message?: string }>;
  const data = ax.response?.data;
  const fromBody = [data?.error, data?.detail].filter(Boolean).join(' | ');
  const parts = [fromBody || undefined, ax.message].filter(Boolean);
  if (parts.length) return parts.join(' | ');
  return err instanceof Error ? err.message : String(err);
}

export function applyAmountFix(amount: number, fix?: TriageFix): number {
  if (fix?.field === 'amount') {
    return Math.abs(amount);
  }
  return amount;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
