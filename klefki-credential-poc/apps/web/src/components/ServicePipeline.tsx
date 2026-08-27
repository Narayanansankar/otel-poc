import React from 'react';
import type { IssueResponse, ServiceName } from '@klefki-poc/contracts';
import styles from './ServicePipeline.module.css';

interface Props {
  issueResult: IssueResponse | null;
  inFlight: boolean;
}

interface ServiceCardMeta {
  service: ServiceName;
  name: string;
  endpoint: string;
  role: string;
}

const SERVICES: ServiceCardMeta[] = [
  {
    service: 'template-service',
    name: 'Template Service',
    endpoint: 'POST :4001/resolve',
    role: 'Credential template validation & issuable status check',
  },
  {
    service: 'monarcha-service',
    name: 'Monarcha Service',
    endpoint: 'POST :4002/credential/create',
    role: 'KlefkiMonarchaClient credential drafting & amount rules',
  },
  {
    service: 'notify-service',
    name: 'Notify Service',
    endpoint: 'POST :4003/notify',
    role: 'Email / Push notification dispatch with carrier fallback',
  },
  {
    service: 'onchain-service',
    name: 'Onchain Service',
    endpoint: 'POST :4004/wallet/mint',
    role: 'Wallet identity registration & on-chain token/VC mint',
  },
];

export const ServicePipeline: React.FC<Props> = ({ issueResult, inFlight }) => {
  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h3 className={styles.title}>4 Parallel Microservices Pipeline</h3>
          <span className={styles.subtitle}>Promise.allSettled orchestration via runStep()</span>
        </div>
        {issueResult && (
          <div className={styles.traceTag}>
            <span className={styles.traceLabel}>Trace ID:</span>
            <span className={`${styles.traceValue} mono`}>{issueResult.traceId}</span>
          </div>
        )}
      </div>

      <div className={styles.grid}>
        {SERVICES.map((s) => {
          const stepResult = issueResult?.steps?.find((st) => st.service === s.service);
          const isPending = inFlight && !stepResult;
          const isSuccess = stepResult?.ok === true;
          const isFailed = stepResult?.ok === false;

          let statusText = 'IDLE';
          let statusClass = styles.idle;
          if (isPending) {
            statusText = 'CALLING...';
            statusClass = styles.pending;
          } else if (isSuccess) {
            statusText = `OK (${stepResult?.attempts ?? 1} ${stepResult?.attempts === 1 ? 'attempt' : 'attempts'})`;
            statusClass = styles.success;
          } else if (isFailed) {
            statusText = `${stepResult?.finalDecision || 'FAILED'} (${stepResult?.attempts ?? 1} att)`;
            statusClass = stepResult?.finalDecision === 'ABORT' ? styles.abort : styles.failed;
          }

          return (
            <div key={s.service} className={`${styles.card} ${statusClass}`}>
              <div className={styles.cardTop}>
                <div className={styles.nameBlock}>
                  <h4 className={styles.serviceName}>{s.name}</h4>
                  <span className={`${styles.endpoint} mono`}>{s.endpoint}</span>
                </div>
                <span className={styles.statusBadge}>{statusText}</span>
              </div>

              <p className={styles.roleText}>{s.role}</p>

              {stepResult && (
                <div className={styles.resultBox}>
                  {isSuccess ? (
                    <div className={styles.dataJson}>
                      <span className={styles.label}>Response:</span>
                      <pre className="mono">{JSON.stringify(stepResult.data ?? { ok: true }, null, 2)}</pre>
                    </div>
                  ) : (
                    <div className={styles.errorJson}>
                      <span className={styles.labelError}>Error Message:</span>
                      <p className={styles.errMessage}>{stepResult.error_message}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
