import type { TraceListItem } from '../App';
import styles from './TraceList.module.css';
import panel from '../App.module.css';

export function TraceList(props: {
  traces: TraceListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <aside className={`${panel.panel} ${styles.fill}`}>
      <h2>Orders</h2>
      <div className={styles.list}>
        {props.traces.map((t) => (
          <button
            key={t.trace_id}
            type="button"
            className={`${styles.row} ${props.selectedId === t.trace_id ? styles.rowActive : ''}`}
            onClick={() => props.onSelect(t.trace_id)}
          >
            <div className={`${styles.id} mono`}>{t.trace_id.slice(0, 12)}…</div>
            <div className="mono" style={{ color: 'var(--muted)', fontSize: 11 }}>
              {t.in_progress
                ? `IN FLIGHT · ${t.current_step ?? 'starting'}`
                : t.paused
                  ? `PAUSED · ${t.awaiting_service ?? ''} · ${t.paused_for ?? ''}`
                  : `${t.timestamp} · ${t.steps.reduce((n, s) => n + s.attempts, 0)} attempts`}
            </div>
            <div className={styles.badges}>
              {t.paused ? (
                <span className={styles.escalated}>STOPPED AT {t.awaiting_service}</span>
              ) : null}
              {t.steps.map((s) => {
                const cls = s.ok
                  ? styles.ok
                  : s.finalDecision === 'ABORT'
                    ? styles.aborted
                    : styles.escalated;
                const label = s.ok
                  ? 'OK'
                  : s.finalDecision === 'ABORT'
                    ? 'ABORTED'
                    : 'ESCALATED';
                return (
                  <span key={s.service} className={cls}>
                    {s.service.replace('-service', '')} {label}
                  </span>
                );
              })}
            </div>
          </button>
        ))}
      </div>
    </aside>
  );
}
