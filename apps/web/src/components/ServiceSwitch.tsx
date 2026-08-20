import { useEffect, useState } from 'react';
import { api } from '../lib';
import panel from '../App.module.css';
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
    <aside className={panel.panel}>
      <h2>Kill switches</h2>
      {rows.map((row) => (
        <div key={row.name} className={styles.row}>
          <div>
            <div>{row.name.replace('-service', '')}</div>
            <div className={`mono ${row.up ? styles.up : styles.down}`}>
              :{row.port} {row.up ? 'UP' : 'DOWN'}
            </div>
          </div>
          <button
            type="button"
            disabled={busy === row.name}
            onClick={() => void toggle(row)}
          >
            {row.up ? 'Stop' : 'Start'}
          </button>
        </div>
      ))}
    </aside>
  );
}
