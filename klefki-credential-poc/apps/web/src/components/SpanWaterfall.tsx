import React from 'react';
import type { SpanRecord } from '@klefki-poc/contracts';
import { formatTime } from '../lib';
import styles from './SpanWaterfall.module.css';

interface Props {
  spans: SpanRecord[];
}

export const SpanWaterfall: React.FC<Props> = ({ spans }) => {
  if (!spans || spans.length === 0) {
    return (
      <div className={styles.empty}>
        <span className={styles.emptyTitle}>OpenTelemetry Span Waterfall</span>
        <p className={styles.emptyText}>No active spans captured for this trace yet.</p>
      </div>
    );
  }

  const sortedSpans = [...spans].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  const traceStart = new Date(sortedSpans[0]!.timestamp).getTime();
  const maxEnd = Math.max(
    ...sortedSpans.map((s) => new Date(s.timestamp).getTime() - traceStart + (s.duration_ms || 1)),
    1,
  );

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h3 className={styles.title}>OpenTelemetry Tracing Waterfall</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className={styles.subtitle}>{spans.length} spans recorded in MongoDB (traces.spans)</span>
            {spans[0]?.batch_id && (
              <span
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--accent-cyan)',
                  background: 'rgba(6, 182, 212, 0.12)',
                  border: '1px solid rgba(6, 182, 212, 0.3)',
                  padding: '1px 6px',
                  borderRadius: '4px',
                }}
                className="mono"
              >
                Batch: {spans[0].batch_id}
              </span>
            )}
          </div>
        </div>
        <span className={`${styles.totalDuration} mono`}>Total Duration: {maxEnd} ms</span>
      </div>

      <div className={styles.table}>
        <div className={styles.tableHeader}>
          <span className={styles.colService}>Service & Endpoint</span>
          <span className={styles.colStatus}>Status</span>
          <span className={styles.colTime}>Start Time</span>
          <span className={styles.colDuration}>Duration</span>
          <span className={styles.colTimeline}>Timeline</span>
        </div>

        <div className={styles.rows}>
          {sortedSpans.map((span, idx) => {
            const startOffset = Math.max(0, new Date(span.timestamp).getTime() - traceStart);
            const leftPct = (startOffset / maxEnd) * 100;
            const widthPct = Math.max(2, ((span.duration_ms || 1) / maxEnd) * 100);

            const isSuccess = span.status_code >= 200 && span.status_code < 300;
            const isAbort = span.status_code === 403;
            const isWarn = span.status_code === 429 || span.status_code === 503;

            let statusClass = styles.badgeOk;
            if (isAbort) statusClass = styles.badgeAbort;
            else if (isWarn) statusClass = styles.badgeWarn;
            else if (!isSuccess) statusClass = styles.badgeErr;

            return (
              <div key={`${span.span_id}-${idx}`} className={styles.row}>
                <div className={styles.colService}>
                  <span className={styles.serviceTag}>{span.service}</span>
                  <span className={`${styles.endpointTag} mono`}>{span.endpoint}</span>
                  {span.error_message && (
                    <span className={styles.errTag} title={span.error_message}>
                      {span.error_message}
                    </span>
                  )}
                </div>

                <div className={styles.colStatus}>
                  <span className={`${styles.statusBadge} ${statusClass} mono`}>
                    {span.status_code || '-'}
                  </span>
                </div>

                <div className={`${styles.colTime} mono`}>
                  {formatTime(span.timestamp)}
                </div>

                <div className={`${styles.colDuration} mono`}>
                  {span.duration_ms} ms
                </div>

                <div className={styles.colTimeline}>
                  <div className={styles.timelineTrack}>
                    <div
                      className={`${styles.timelineBar} ${isSuccess ? styles.barOk : isAbort ? styles.barAbort : styles.barErr}`}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                      }}
                      title={`${span.service}: ${span.duration_ms}ms`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
