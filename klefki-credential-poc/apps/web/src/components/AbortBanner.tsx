import React from 'react';
import type { TriageLogRecord } from '@klefki-poc/contracts';
import styles from './AbortBanner.module.css';

interface Props {
  triage: TriageLogRecord[];
}

export const AbortBanner: React.FC<Props> = ({ triage }) => {
  const abortDecision = triage.find((d) => d.action === 'ABORT');
  if (!abortDecision) return null;

  return (
    <div className={styles.banner}>
      <div className={styles.icon}>⚠️</div>
      <div className={styles.content}>
        <div className={styles.top}>
          <strong className={styles.title}>IMMEDIATE ABORT TRIGGERED</strong>
          <span className={`${styles.badge} mono`}>Attempt #{abortDecision.attempt_number}</span>
        </div>
        <p className={styles.desc}>
          {abortDecision.reason || 'Access control refusal detected. Retrying would exacerbate provider block.'}
        </p>
        {abortDecision.matched_pattern && (
          <div className={styles.pattern}>
            <span>Matched Access Control Pattern:</span>
            <code className="mono">{abortDecision.matched_pattern}</code>
          </div>
        )}
      </div>
    </div>
  );
};
