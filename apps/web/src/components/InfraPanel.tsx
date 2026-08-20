import { useEffect, useState } from 'react';
import { api } from '../lib';
import panel from '../App.module.css';
import styles from './InfraPanel.module.css';

interface StockRow {
  sku: string;
  on_hand: number;
}

interface LedgerRow {
  transactionId: string;
  amount: number;
  card_last4: string;
  outcome: string;
}

interface InboxRow {
  to: string;
  subject?: string;
  received_at: string;
}

interface BlocksPayload {
  receipts: { txHash: string; orderId: string; walletAddress: string }[];
}

export function InfraPanel() {
  const [stock, setStock] = useState<StockRow[]>([]);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [inbox, setInbox] = useState<InboxRow[]>([]);
  const [blocks, setBlocks] = useState<BlocksPayload['receipts']>([]);

  useEffect(() => {
    const tick = () => {
      void api<StockRow[]>('/infra/stock').then(setStock).catch(() => undefined);
      void api<LedgerRow[]>('/infra/ledger').then(setLedger).catch(() => undefined);
      void api<InboxRow[]>('/infra/inbox').then(setInbox).catch(() => undefined);
      void api<BlocksPayload>('/infra/blocks')
        .then((b) => setBlocks(b.receipts ?? []))
        .catch(() => undefined);
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => clearInterval(id);
  }, []);

  return (
    <aside className={`${panel.panel} ${styles.fill}`}>
      <h2>Live infrastructure</h2>
      <h3 className={styles.h}>inventory.stock</h3>
      <ul className={styles.ul}>
        {stock.map((s) => (
          <li key={s.sku} className="mono">
            {s.sku}: {s.on_hand}
          </li>
        ))}
      </ul>
      <h3 className={styles.h}>payments.ledger</h3>
      <ul className={styles.ul}>
        {ledger.slice(0, 3).map((l) => (
          <li key={l.transactionId} className="mono">
            {l.outcome} {l.amount} …{l.card_last4}
          </li>
        ))}
      </ul>
      <h3 className={styles.h}>SMTP inbox</h3>
      <ul className={styles.ul}>
        {inbox.slice(0, 3).map((m, i) => (
          <li key={i} className="mono">
            {m.to}
          </li>
        ))}
      </ul>
      <h3 className={styles.h}>chain receipts</h3>
      <ul className={styles.ul}>
        {blocks.slice(0, 3).map((b) => (
          <li key={b.txHash} className="mono">
            {b.txHash.slice(0, 18)}…
          </li>
        ))}
      </ul>
    </aside>
  );
}
