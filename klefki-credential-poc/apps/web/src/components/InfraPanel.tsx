import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../lib';
import styles from './InfraPanel.module.css';

interface ServiceHealth {
  name: string;
  port: number;
  url: string;
  ok: boolean;
}

const INFRA_NODES: { name: string; port: number; url: string }[] = [
  { name: 'main-service', port: 3000, url: 'http://127.0.0.1:3000/health' },
  { name: 'template-service', port: 4001, url: 'http://127.0.0.1:4001/health' },
  { name: 'monarcha-service', port: 4002, url: 'http://127.0.0.1:4002/health' },
  { name: 'notify-service', port: 4003, url: 'http://127.0.0.1:4003/health' },
  { name: 'onchain-service', port: 4004, url: 'http://127.0.0.1:4004/health' },
];

export const InfraPanel: React.FC = () => {
  const [nodes, setNodes] = useState<ServiceHealth[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    const results = await Promise.all(
      INFRA_NODES.map(async (node) => {
        try {
          const res = await fetch(node.url, { method: 'GET' });
          return { ...node, ok: res.ok };
        } catch {
          return { ...node, ok: false };
        }
      }),
    );
    setNodes(results);
  }, []);

  useEffect(() => {
    void checkHealth();
    const timer = setInterval(() => {
      void checkHealth();
    }, 4000);
    return () => clearInterval(timer);
  }, [checkHealth]);

  const handleResetCounters = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await Promise.all([
        fetch('http://127.0.0.1:4003/admin/reset', { method: 'POST' }).catch(() => undefined),
        fetch('http://127.0.0.1:4004/admin/reset', { method: 'POST' }).catch(() => undefined),
      ]);
      setMsg('Downstream counters cleared (notify & onchain once maps).');
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setTimeout(() => setMsg(null), 3000);
    }
  };

  const handleClearTraces = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api('/admin/clear-traces', { method: 'POST' });
      setMsg('MongoDB trace collections cleared.');
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setTimeout(() => setMsg(null), 3000);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h3 className={styles.title}>Microservices Infrastructure</h3>
        <span className={styles.subtitle}>Port status & admin controls</span>
      </div>

      <div className={styles.nodeList}>
        {nodes.map((node) => (
          <div key={node.port} className={styles.nodeItem}>
            <div className={styles.nodeInfo}>
              <span className={`${styles.statusDot} ${node.ok ? styles.dotOk : styles.dotErr}`} />
              <span className={styles.nodeName}>{node.name}</span>
            </div>
            <span className={`${styles.nodePort} mono`}>:{node.port}</span>
          </div>
        ))}
      </div>

      {msg && <div className={styles.msgBanner}>{msg}</div>}

      <div className={styles.actions}>
        <button
          className={styles.actionBtn}
          onClick={handleResetCounters}
          disabled={busy}
        >
          Reset Downstream Counters
        </button>

        <button
          className={`${styles.actionBtn} ${styles.clearBtn}`}
          onClick={handleClearTraces}
          disabled={busy}
        >
          Clear MongoDB Traces
        </button>
      </div>
    </div>
  );
};
