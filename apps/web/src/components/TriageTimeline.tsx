import type { TriageLogRecord } from '@otel-poc/contracts';
import { PatternHighlight } from './PatternHighlight';
import { actionClass, actionLabel } from '../lib';
import styles from './TriageTimeline.module.css';

export function TriageTimeline(props: { decisions: TriageLogRecord[] }) {
  return (
    <div>
      <h2>Triage timeline</h2>
      {props.decisions.length === 0 ? (
        <p>No triage entries — either a happy path or nothing selected.</p>
      ) : (
        <ol className={styles.list}>
          {props.decisions.map((d, i) => (
            <li key={`${d.trace_id}-${d.service}-${d.attempt_number}-${i}`}>
              <div className={`${styles.badge} ${styles[actionClass(d.action)]}`}>
                {actionLabel(d.action)}
              </div>
              <div>
                <div className="mono">
                  {d.service} · attempt {d.attempt_number}
                </div>
                <p>{d.reason}</p>
                <PatternHighlight
                  errorMessage={d.error_message}
                  matchedPattern={d.matched_pattern}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
