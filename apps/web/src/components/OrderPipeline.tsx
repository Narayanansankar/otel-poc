import type { CheckoutResponse, StepResult } from '@otel-poc/contracts';
import panel from '../App.module.css';
import styles from './OrderPipeline.module.css';

const PIPELINE: { id: StepResult['service']; label: string; meaning: string }[] = [
  { id: 'inventory-service', label: '1 · Stock', meaning: 'Reserve item' },
  { id: 'payment-service', label: '2 · Pay', meaning: 'Charge card' },
  { id: 'notification-service', label: '3 · Notify', meaning: 'Send receipt' },
  { id: 'chain-service', label: '4 · Chain', meaning: 'Mint receipt' },
];

function statusOf(
  id: StepResult['service'],
  checkout: CheckoutResponse | null,
  inFlight: boolean,
): 'ok' | 'run' | 'fail' | 'skip' | 'wait' {
  const step = checkout?.steps.find((s) => s.service === id);
  const idx = PIPELINE.findIndex((p) => p.id === id);
  const waitIdx = PIPELINE.findIndex((p) => p.id === checkout?.awaiting_service);
  if (step?.ok) return 'ok';
  if (step && !step.ok) return 'fail';
  if (checkout?.paused && waitIdx >= 0 && idx > waitIdx) return 'skip';
  if (inFlight && checkout?.current_step === id) return 'run';
  return 'wait';
}

const LABEL: Record<string, string> = {
  ok: 'Done',
  run: 'Running…',
  fail: 'Stopped here',
  skip: 'Not run',
  wait: 'Waiting',
};

export function OrderPipeline(props: {
  checkout: CheckoutResponse | null;
  inFlight: boolean;
}) {
  return (
    <div>
      <div className={panel.rowTitle}>
        <h2>This order</h2>
        {props.inFlight ? <span className={panel.flight}>IN FLIGHT</span> : null}
      </div>
      <div className={styles.track}>
        {PIPELINE.map((p) => {
          const st = statusOf(p.id, props.checkout, props.inFlight);
          return (
            <div key={p.id} className={`${styles.step} ${styles[st] ?? ''}`}>
              <h3>{p.label}</h3>
              <p>{p.meaning}</p>
              <p>{LABEL[st]}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
