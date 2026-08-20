import { useEffect, useMemo, useState } from 'react';
import {
  CATALOG,
  DEFAULT_CHECKOUT,
  APPROVED_CARD,
  DECLINED_CARD,
  VALID_WALLET,
  type CheckoutRequest,
} from '@otel-poc/contracts';
import { api } from '../lib';
import panel from '../App.module.css';
import styles from './Shop.module.css';

interface StockRow {
  sku: string;
  on_hand: number;
}

export function Shop(props: {
  disabled: boolean;
  currentStep?: string;
  onCheckout: (request: CheckoutRequest) => void;
}) {
  const [stock, setStock] = useState<StockRow[]>([]);
  const [sku, setSku] = useState(CATALOG[0].sku);
  const [quantity, setQuantity] = useState(1);
  const [cardMode, setCardMode] = useState<'approve' | 'decline'>('approve');
  const [amountMode, setAmountMode] = useState<'catalog' | 'negative'>('catalog');
  const [email, setEmail] = useState('customer@example.com');
  const [wallet, setWallet] = useState(VALID_WALLET);

  useEffect(() => {
    const tick = () => {
      void api<StockRow[]>('/infra/stock').then(setStock).catch(() => undefined);
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => clearInterval(id);
  }, []);

  const product = CATALOG.find((p) => p.sku === sku) ?? CATALOG[0];
  const onHand = stock.find((s) => s.sku === sku)?.on_hand;
  const catalogTotal = useMemo(() => product.price * quantity, [product.price, quantity]);
  const amount = amountMode === 'negative' ? -catalogTotal : catalogTotal;

  function submit() {
    props.onCheckout({
      ...DEFAULT_CHECKOUT,
      sku: product.sku,
      quantity,
      amount,
      cardNumber: cardMode === 'approve' ? APPROVED_CARD : DECLINED_CARD,
      recipient: email,
      walletAddress: wallet,
      orderId: `ord_${Date.now()}`,
    });
  }

  return (
    <aside className={panel.panel}>
      <div className={styles.grid}>
        {CATALOG.map((p) => {
          const units = stock.find((s) => s.sku === p.sku)?.on_hand;
          return (
            <button
              key={p.sku}
              type="button"
              className={`${styles.card} ${sku === p.sku ? styles.cardSelected : ''}`}
              onClick={() => setSku(p.sku)}
            >
              <strong>{p.name}</strong>
              <span className={styles.price}>${p.price}</span>
              <div className={`${styles.stock} ${units === 0 ? styles.oos : ''} mono`}>
                {units === undefined ? '…' : units === 0 ? '0 stock' : `${units} stock`}
              </div>
            </button>
          );
        })}
      </div>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label>
          Qty
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value) || 1)}
          />
        </label>
        <label className={styles.wide}>
          Amount sent
          <select
            value={amountMode}
            onChange={(e) => setAmountMode(e.target.value as 'catalog' | 'negative')}
          >
            <option value="catalog">${catalogTotal.toFixed(2)} (qty × price)</option>
            <option value="negative">-${catalogTotal.toFixed(2)} — RETRY_WITH_FIX</option>
          </select>
        </label>
        <label className={styles.wide}>
          Card
          <select
            value={cardMode}
            onChange={(e) => setCardMode(e.target.value as 'approve' | 'decline')}
          >
            <option value="approve">4111…1111 approve</option>
            <option value="decline">4000…0002 decline (human)</option>
          </select>
        </label>
        <label className={styles.wide}>
          Email
          <select value={email} onChange={(e) => setEmail(e.target.value)}>
            <option value="customer@example.com">customer@example.com</option>
            <option value="always-fail@test.local">
              always-fail@ — RETRY_AS_IS then OK
            </option>
            <option value="permanently-fails@test.local">
              permanently-fails@ — retry then human
            </option>
          </select>
        </label>
        <label className={styles.wide}>
          Wallet
          <select value={wallet} onChange={(e) => setWallet(e.target.value)}>
            <option value={VALID_WALLET}>valid wallet</option>
            <option value="congested-rpc-wallet">congested — RETRY_AS_IS then human</option>
            <option value="restricted-rpc-wallet">restricted — ABORT</option>
          </select>
        </label>
        <button type="submit" disabled={props.disabled}>
          Place order
        </button>
      </form>
      {onHand === 0 ? (
        <p className={styles.hint}>Out of stock — inventory will escalate.</p>
      ) : null}
      {props.currentStep && props.currentStep !== 'done' ? (
        <div className={styles.phase}>
          Now calling {props.currentStep}. Stop a later service now to force retries.
        </div>
      ) : null}
    </aside>
  );
}
