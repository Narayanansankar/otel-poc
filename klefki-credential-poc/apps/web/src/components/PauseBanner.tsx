import type { IssueResponse } from '@klefki-poc/contracts';
import { api } from '../lib';
import styles from './PauseBanner.module.css';

export function PauseBanner(props: {
  issue: IssueResponse | null;
  onResumed: () => void;
}) {
  const c = props.issue;
  if (!c?.paused || !c.awaiting_service) return null;
  const outage = c.pause_kind === 'outage';

  return (
    <aside className={styles.banner}>
      <h2>Paused — human intervention required</h2>
      <p>
        Credential <strong>{c.paused_for ?? c.traceId}</strong> stopped at{' '}
        <strong>{c.awaiting_service}</strong> after triage escalated. Later steps did not run.
      </p>
      {outage ? (
        <p>
          The service appears to have crashed. The system did not retry automatically —
          find out why it went down, start it from the <strong>Kill switches</strong> panel,
          then click Resume. Other credentials are not affected.
        </p>
      ) : (
        <p>
          This is a business reject (Monarcha decline, retired template, onchain restriction).
          Investigate the underlying data, then click Resume to retry this step only.
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          void api(`/credential/${c.traceId}/resume`, { method: 'POST' }).then(props.onResumed);
        }}
      >
        Resume this credential
      </button>
    </aside>
  );
}
