import { useCallback, useEffect, useState } from 'react';
import type {
  CheckoutRequest,
  CheckoutResponse,
  SpanRecord,
  TriageLogRecord,
} from '@otel-poc/contracts';
import { api } from './lib';
import { Shop } from './components/Shop';
import { ServiceSwitch } from './components/ServiceSwitch';
import { TraceList } from './components/TraceList';
import { SpanWaterfall } from './components/SpanWaterfall';
import { TriageTimeline } from './components/TriageTimeline';
import { InfraPanel } from './components/InfraPanel';
import { PauseBanner } from './components/PauseBanner';
import { AbortBanner } from './components/AbortBanner';
import { OrderPipeline } from './components/OrderPipeline';
import { LogViewer } from './components/LogViewer';
import styles from './App.module.css';

export interface TraceListItem {
  trace_id: string;
  timestamp: string;
  in_progress?: boolean;
  paused?: boolean;
  paused_for?: string;
  awaiting_service?: string;
  current_step?: string;
  steps: {
    service: string;
    ok: boolean;
    attempts: number;
    finalDecision?: string;
  }[];
}

export function App() {
  const [traces, setTraces] = useState<TraceListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [spans, setSpans] = useState<SpanRecord[]>([]);
  const [triage, setTriage] = useState<TriageLogRecord[]>([]);
  const [checkout, setCheckout] = useState<CheckoutResponse | null>(null);
  const [currentStep, setCurrentStep] = useState<string | undefined>();
  const [inFlight, setInFlight] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshList = useCallback(async () => {
    const rows = await api<TraceListItem[]>('/traces');
    setTraces(rows);
  }, []);

  const loadTrace = useCallback(async (id: string) => {
    const detail = await api<CheckoutResponse>(`/checkouts/${id}`).catch(() => null);
    const fallback = await api<{ spans: SpanRecord[]; triage_decisions: TriageLogRecord[] }>(
      `/traces/${id}`,
    );
    setSpans(detail?.spans?.length ? detail.spans : fallback.spans);
    setTriage(
      detail?.triage_decisions?.length ? detail.triage_decisions : fallback.triage_decisions,
    );
    setCheckout(detail);
    setCurrentStep(detail?.current_step);
    if (detail?.in_progress === true) setInFlight(true);
    if (detail && detail.in_progress === false) setInFlight(false);
  }, []);

  useEffect(() => {
    void refreshList().catch((e: unknown) =>
      setError(e instanceof Error ? e.message : String(e)),
    );
    const t = setInterval(() => {
      void refreshList().catch(() => undefined);
    }, 1500);
    return () => clearInterval(t);
  }, [refreshList]);

  useEffect(() => {
    if (selectedId) void loadTrace(selectedId);
  }, [selectedId, loadTrace, traces]);

  async function runCheckout(request: CheckoutRequest) {
    setInFlight(true);
    setError(null);
    try {
      const started = await api<{ traceId: string }>('/checkout', {
        method: 'POST',
        body: JSON.stringify(request),
      });
      setSelectedId(started.traceId);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
      setInFlight(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.col}>
        <Shop
          disabled={inFlight}
          currentStep={inFlight ? currentStep : undefined}
          onCheckout={(req) => void runCheckout(req)}
        />
        <div className={styles.grow}>
          <TraceList traces={traces} selectedId={selectedId} onSelect={setSelectedId} />
        </div>
      </div>

      <section className={`${styles.panel} ${styles.center}`}>
        {error ? <p>{error}</p> : null}
        <OrderPipeline checkout={checkout} inFlight={inFlight} />
        <PauseBanner
          checkout={checkout}
          onResumed={() => {
            if (selectedId) void loadTrace(selectedId);
          }}
        />
        <AbortBanner triage={triage} spans={spans} />
        <div className={styles.centerScroll}>
          <SpanWaterfall spans={spans} />
          <TriageTimeline decisions={triage} />
          <LogViewer traceId={selectedId} />
        </div>
      </section>

      <div className={styles.col}>
        <ServiceSwitch />
        <div className={styles.grow}>
          <InfraPanel />
        </div>
      </div>
    </div>
  );
}
