import type { CheckoutResponse } from '@otel-poc/contracts';
import { api } from '../lib';
import styles from './PauseBanner.module.css';

export function PauseBanner(props: {
  checkout: CheckoutResponse | null;
  onResumed: () => void;
}) {
  const c = props.checkout;
  if (!c?.paused || !c.awaiting_service) return null;
  const outage = c.pause_kind === 'outage';
  return (
    <aside className={styles.banner}>
      <h2>Paused for a human — this customer only</h2>
      <p>
        Order <strong>{c.paused_for ?? c.traceId}</strong> stopped at{' '}
        <strong>{c.awaiting_service}</strong> after triage escalated. Later steps
        (notify, chain, …) did not run.
      </p>
      {outage ? (
        <p>
        This looked like a crashed process — the system did not retry or restart
        it automatically, so you can find out why it crashed. Start the service
        yourself (Admin panel) once you have investigated, then click Resume.
        Other shoppers are not unpaused.
        </p>
      ) : (
        <p>
          This is a business reject (stock, card, policy), not a crashed process.
          Resume retries this step only after you have fixed the underlying data.
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          void api(`/checkouts/${c.traceId}/resume`, { method: 'POST' }).then(props.onResumed);
        }}
      >
        Resume this order
      </button>
    </aside>
  );
}
