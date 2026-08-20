import type { SpanRecord, TriageLogRecord } from '@otel-poc/contracts';
import styles from './AbortBanner.module.css';

export function AbortBanner(props: {
  triage: TriageLogRecord[];
  spans: SpanRecord[];
}) {
  const abort = props.triage.find((d) => d.action === 'ABORT');
  if (!abort) return null;
  const calls = props.spans.filter((s) => s.service === abort.service).length;
  return (
    <aside className={styles.banner}>
      <h2>Immediate ABORT</h2>
      <p>
        Restricted-content check stopped <strong>{abort.service}</strong> on attempt{' '}
        <strong>{abort.attempt_number}</strong> (span call count for that service:{' '}
        <strong>{calls || abort.attempt_number}</strong>). Retrying was skipped because
        the error text indicated the caller is not permitted — further attempts can
        deepen a block.
      </p>
    </aside>
  );
}
