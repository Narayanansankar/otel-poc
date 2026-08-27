import React from 'react';
import type { TriageLogRecord } from '@klefki-poc/contracts';
import { formatTime } from '../lib';
import styles from './TriageTimeline.module.css';

interface Props {
  decisions: TriageLogRecord[];
}

export const TriageTimeline: React.FC<Props> = ({ decisions }) => {
  if (!decisions || decisions.length === 0) {
    return (
      <div className={styles.empty}>
        <span className={styles.emptyTitle}>Triage Decision Log</span>
        <p className={styles.emptyText}>Zero triage decisions triggered (clean execution / happy path).</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h3 className={styles.title}>Content-Based Triage Decisions</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className={styles.subtitle}>{decisions.length} decision(s) recorded in MongoDB (traces.triage_log)</span>
            {decisions[0]?.batch_id && (
              <span
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--accent-yellow)',
                  background: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  padding: '1px 6px',
                  borderRadius: '4px',
                }}
                className="mono"
              >
                Batch: {decisions[0].batch_id}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className={styles.timeline}>
        {decisions.map((d, index) => {
          const isAbort = d.action === 'ABORT';
          const isFix = d.action === 'RETRY_WITH_FIX';
          const isRetry = d.action === 'RETRY_AS_IS';
          const isEscalate = d.action === 'ESCALATE_TO_HUMAN';

          let actionClass = styles.actionEscalate;
          if (isAbort) actionClass = styles.actionAbort;
          else if (isFix) actionClass = styles.actionFix;
          else if (isRetry) actionClass = styles.actionRetry;

          return (
            <div key={`${d.service}-${d.attempt_number}-${index}`} className={`${styles.item} ${actionClass}`}>
              <div className={styles.timelinePoint} />
              <div className={styles.itemCard}>
                <div className={styles.itemTop}>
                  <div className={styles.leftMeta}>
                    <span className={styles.service}>{d.service}</span>
                    <span className={styles.attemptBadge}>Attempt #{d.attempt_number}</span>
                    <span className={`${styles.actionChip} ${actionClass}`}>{d.action}</span>
                  </div>
                  <span className={`${styles.time} mono`}>{formatTime(d.timestamp)}</span>
                </div>

                {d.matched_pattern && (
                  <div className={styles.patternRow}>
                    <span className={styles.patternLabel}>Matched Pattern:</span>
                    <span className={`${styles.patternValue} mono`}>{d.matched_pattern}</span>
                  </div>
                )}

                <p className={styles.reasonText}>
                  <strong>Reason:</strong> {d.reason}
                </p>

                {d.error_message && (
                  <div className={styles.errorBox}>
                    <span className={styles.errorLabel}>Original Error:</span>
                    <span className={`${styles.errorSnippet} mono`}>{d.error_message}</span>
                  </div>
                )}

                {d.ai_explanation && (
                  <div className={styles.aiBox}>
                    <span className={styles.aiLabel}>
                      AI Analysis
                      {d.ai_confidence !== undefined && (
                        <span className={styles.aiConfidence}>
                          {Math.round(d.ai_confidence * 100)}% confident
                        </span>
                      )}
                    </span>
                    <p className={styles.aiText}>{d.ai_explanation}</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
