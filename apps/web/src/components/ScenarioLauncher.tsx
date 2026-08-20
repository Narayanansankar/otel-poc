import { useState } from 'react';
import { DEFAULT_CHECKOUT, SCENARIOS, type CheckoutRequest } from '@otel-poc/contracts';
import styles from './ScenarioLauncher.module.css';
import panel from '../App.module.css';

export function ScenarioLauncher(props: {
  disabled: boolean;
  onLaunch: (request: CheckoutRequest) => void;
}) {
  const [form, setForm] = useState<CheckoutRequest>(DEFAULT_CHECKOUT);

  function set<K extends keyof CheckoutRequest>(key: K, value: CheckoutRequest[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <aside className={panel.panel}>
      <div className={styles.wrap}>
        <h2>Scenarios</h2>
        <div className={styles.grid}>
          {SCENARIOS.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={props.disabled}
              onClick={() => props.onLaunch(s.request)}
            >
              {s.title}
              <small>{s.summary}</small>
            </button>
          ))}
        </div>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            props.onLaunch(form);
          }}
        >
          {(
            [
              ['sku', 'SKU'],
              ['quantity', 'Quantity'],
              ['amount', 'Amount'],
              ['cardNumber', 'Card number'],
              ['notifyChannel', 'Channel'],
              ['recipient', 'Recipient'],
              ['orderId', 'Order ID'],
              ['walletAddress', 'Wallet'],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                value={String(form[key])}
                onChange={(e) => {
                  if (key === 'quantity' || key === 'amount') {
                    set(key, Number(e.target.value) as CheckoutRequest[typeof key]);
                  } else {
                    set(key, e.target.value as CheckoutRequest[typeof key]);
                  }
                }}
              />
            </label>
          ))}
          <button type="submit" disabled={props.disabled}>
            Run checkout
          </button>
        </form>
      </div>
    </aside>
  );
}
