import React, { useEffect, useState, useCallback } from 'react';
import { api, formatTime } from '../lib';
import styles from './LogViewer.module.css';

interface Props {
  traceId: string | null;
}

interface LogEntry {
  service: string;
  method: string;
  path: string;
  status: number;
  duration_ms: number;
  trace_id?: string;
  traceparent?: string;
  timestamp: string;
}

export const LogViewer: React.FC<Props> = ({ traceId }) => {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [autoRefresh, setAutoRefresh] = useState(true);

  const fetchLogs = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (traceId) params.set('traceId', traceId);
      if (serviceFilter !== 'all') params.set('service', serviceFilter);
      params.set('limit', '50');

      const data = await api<LogEntry[]>(`/logs?${params.toString()}`);
      setLogs(data);
    } catch {
      /* ignore background poll error */
    }
  }, [traceId, serviceFilter]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      void fetchLogs();
    }, 2000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchLogs]);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h3 className={styles.title}>Live HTTP Request Logs</h3>
          <span className={styles.subtitle}>MongoDB logs.requests collection</span>
        </div>

        <div className={styles.controls}>
          <select
            className={styles.select}
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
          >
            <option value="all">All Services</option>
            <option value="main-service">main-service</option>
            <option value="template-service">template-service</option>
            <option value="monarcha-service">monarcha-service</option>
            <option value="notify-service">notify-service</option>
            <option value="onchain-service">onchain-service</option>
          </select>

          <button
            className={`${styles.refreshBtn} ${autoRefresh ? styles.activeRefresh : ''}`}
            onClick={() => setAutoRefresh(!autoRefresh)}
          >
            {autoRefresh ? '● Auto-Polling' : '○ Polling Paused'}
          </button>
        </div>
      </div>

      <div className={styles.table}>
        <div className={styles.tableHead}>
          <span className={styles.colTime}>Time</span>
          <span className={styles.colService}>Service</span>
          <span className={styles.colMethod}>Method & Path</span>
          <span className={styles.colStatus}>Status</span>
          <span className={styles.colLatency}>Latency</span>
        </div>

        <div className={styles.rows}>
          {logs.length === 0 ? (
            <div className={styles.empty}>No request logs matching the filter.</div>
          ) : (
            logs.map((log, index) => {
              const isOk = log.status >= 200 && log.status < 300;
              const isErr = log.status >= 400;

              return (
                <div key={`${log.timestamp}-${index}`} className={styles.row}>
                  <span className={`${styles.colTime} mono`}>{formatTime(log.timestamp)}</span>
                  <span className={styles.colService}>{log.service}</span>
                  <span className={`${styles.colMethod} mono`}>
                    <span className={styles.methodBadge}>{log.method}</span> {log.path}
                  </span>
                  <span className={styles.colStatus}>
                    <span className={`${styles.statusChip} ${isOk ? styles.chipOk : isErr ? styles.chipErr : ''} mono`}>
                      {log.status}
                    </span>
                  </span>
                  <span className={`${styles.colLatency} mono`}>{log.duration_ms} ms</span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
