import { useEffect, useState } from 'react';
import { api } from '../lib';
import styles from './ServiceSwitch.module.css';

interface ServiceRow {
  name: string;
  port: number;
  up: boolean;
}

export function ServiceSwitch() {
  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  async function refresh() {
    const data = await api<ServiceRow[]>('/admin/services');
    setRows(data);
  }

  useEffect(() => {
    void refresh().catch(() => undefined);
    const id = setInterval(() => {
      void refresh().catch(() => undefined);
    }, 1500);
    return () => clearInterval(id);
  }, []);

  async function toggle(row: ServiceRow) {
    setBusy(row.name);
    try {
      const path = row.up
        ? `/admin/services/${row.name}/stop`
        : `/admin/services/${row.name}/start`;
      await api(path, { method: 'POST' });
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.panel}>
      <h2>Kill switches</h2>
      <p className={styles.hint}>Stop a service while an issue is in-flight to trigger the outage detection + pause/resume flow.</p>
      {rows.map((row) => (
        <div key={row.name} className={styles.row}>
          <div>
            <div className={styles.svcName}>{row.name}</div>
            <div className={`${styles.port} ${row.up ? styles.up : styles.down}`}>
              :{row.port} {row.up ? 'UP' : 'DOWN'}
            </div>
          </div>
          <button
            type="button"
            disabled={busy === row.name}
            className={row.up ? styles.stopBtn : styles.startBtn}
            onClick={() => void toggle(row)}
          >
            {busy === row.name ? '…' : row.up ? 'Stop' : 'Start'}
          </button>
        </div>
      ))}
    </div>
  );
}
