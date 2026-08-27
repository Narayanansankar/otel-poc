import React from 'react';
import { formatTime } from '../lib';
import styles from './TraceList.module.css';

export interface TraceListItem {
  trace_id: string;
  timestamp: string;
  batch_id?: string;
  student_name?: string;
}

interface Props {
  traces: TraceListItem[];
  selectedId: string | null;
  onSelect: (traceId: string) => void;
  onRefresh: () => void;
}

export const TraceList: React.FC<Props> = ({ traces, selectedId, onSelect, onRefresh }) => {
  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h3 className={styles.title}>Recent Traces</h3>
          <span className={styles.subtitle}>MongoDB traces.issues collection</span>
        </div>
        <button className={styles.refreshBtn} onClick={onRefresh} title="Refresh traces">
          ↻
        </button>
      </div>

      <div className={styles.list}>
        {traces.length === 0 ? (
          <div className={styles.empty}>No traces recorded yet.</div>
        ) : (
          traces.map((t) => {
            const isSelected = selectedId === t.trace_id;

            return (
              <button
                key={t.trace_id}
                className={`${styles.item} ${isSelected ? styles.selected : ''}`}
                onClick={() => onSelect(t.trace_id)}
              >
                <div className={styles.itemTop}>
                  <span className={`${styles.traceId} mono`}>{t.trace_id.slice(0, 12)}...</span>
                  <span className={`${styles.time} mono`}>{formatTime(t.timestamp)}</span>
                </div>
                {(t.student_name || t.batch_id) && (
                  <div
                    style={{
                      display: 'flex',
                      gap: '6px',
                      alignItems: 'center',
                      marginTop: '3px',
                      fontSize: '0.68rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {t.student_name && (
                      <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                        👤 {t.student_name}
                      </span>
                    )}
                    {t.batch_id && (
                      <span className="mono" style={{ color: 'var(--accent-cyan)' }}>
                        🏷️ {t.batch_id.slice(0, 10)}...
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
