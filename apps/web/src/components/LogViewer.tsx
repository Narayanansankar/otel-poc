import { useEffect, useState } from 'react';
import { api } from '../lib';
import styles from './LogViewer.module.css';

interface RequestLog {
  service: string;
  method: string;
  path: string;
  status: number;
  duration_ms: number;
  trace_id?: string;
  timestamp: string;
}

const SERVICE_COLORS: Record<string, string> = {
  'inventory-service': '#22c55e',
  'payment-service': '#3b82f6',
  'notification-service': '#f59e0b',
  'chain-service': '#8b5cf6',
  'chain-rpc-node': '#ec4899',
  'smtp-sink': '#06b6d4',
  'main-service': '#64748b',
};

export function LogViewer({ traceId }: { traceId: string | null }) {
  const [logs, setLogs] = useState<RequestLog[]>([]);
  const [serviceFilter, setServiceFilter] = useState('');

  useEffect(() => {
    if (!traceId) {
      setLogs([]);
      return;
    }
    const params = new URLSearchParams({ traceId });
    void api<RequestLog[]>(`/logs?${params.toString()}`).then(setLogs).catch(() => undefined);
  }, [traceId]);

  const displayed = serviceFilter
    ? logs.filter((l) => l.service === serviceFilter)
    : logs;

  const services = [...new Set(logs.map((l) => l.service))].sort();

  if (!traceId) {
    return (
      <div className={styles.empty}>Select a trace to view microservice logs</div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <span className={styles.title}>Request Logs</span>
        <select
          value={serviceFilter}
          onChange={(e) => setServiceFilter(e.target.value)}
          className={styles.filter}
        >
          <option value="">All services</option>
          {services.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <span className={styles.count}>{displayed.length} entries</span>
      </div>

      {displayed.length === 0 ? (
        <div className={styles.empty}>No logs found for this trace</div>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Time</th>
              <th>Service</th>
              <th>Method</th>
              <th>Path</th>
              <th>Status</th>
              <th>Duration</th>
            </tr>
          </thead>
          <tbody>
            {displayed.map((log, i) => (
              <tr key={i} className={log.status >= 400 ? styles.error : styles.ok}>
                <td className={styles.mono}>
                  {new Date(log.timestamp).toLocaleTimeString()}
                </td>
                <td>
                  <span
                    className={styles.badge}
                    style={{ background: SERVICE_COLORS[log.service] ?? '#64748b' }}
                  >
                    {log.service.replace('-service', '')}
                  </span>
                </td>
                <td className={styles.mono}>{log.method}</td>
                <td className={styles.mono}>{log.path}</td>
                <td className={`${styles.mono} ${log.status >= 400 ? styles.statusError : styles.statusOk}`}>
                  {log.status}
                </td>
                <td className={styles.mono}>{log.duration_ms}ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
