import React, { useState, useEffect, useCallback, useRef } from 'react';
import type {
  IssueRequest,
  IssueResponse,
  SpanRecord,
  TriageLogRecord,
} from '@klefki-poc/contracts';
import { api } from './lib';
import { ScenarioLauncher } from './components/ScenarioLauncher';
import { CredentialIssueForm } from './components/CredentialIssueForm';
import { ServicePipeline } from './components/ServicePipeline';
import { SpanWaterfall } from './components/SpanWaterfall';
import { TriageTimeline } from './components/TriageTimeline';
import { AbortBanner } from './components/AbortBanner';
import { LogViewer } from './components/LogViewer';
import { InfraPanel } from './components/InfraPanel';
import { TraceList, type TraceListItem } from './components/TraceList';
import { BulkUpload } from './components/BulkUpload';
import { ServiceSwitch } from './components/ServiceSwitch';
import { PauseBanner } from './components/PauseBanner';
import styles from './App.module.css';

type ActiveTab = 'single' | 'bulk';

export function App() {
  const [tab, setTab] = useState<ActiveTab>('single');
  const [traces, setTraces] = useState<TraceListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [spans, setSpans] = useState<SpanRecord[]>([]);
  const [triage, setTriage] = useState<TriageLogRecord[]>([]);
  const [issueResult, setIssueResult] = useState<IssueResponse | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string | undefined>();
  const [inFlight, setInFlight] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Polling ref for in-progress issues
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeTraceId = useRef<string | null>(null);

  const refreshTraces = useCallback(async () => {
    try {
      const list = await api<TraceListItem[]>('/traces');
      setTraces(list);
    } catch {
      /* ignore */
    }
  }, []);

  const loadTraceDetail = useCallback(async (traceId: string) => {
    try {
      const detail = await api<{ spans: SpanRecord[]; triage_decisions: TriageLogRecord[] }>(
        `/traces/${traceId}`,
      );
      setSpans(detail.spans || []);
      setTriage(detail.triage_decisions || []);
    } catch {
      /* ignore */
    }
  }, []);

  // Stop polling when the issue is no longer in-flight
  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  // Poll GET /credential/:traceId every 1.5 s to track live pipeline progress
  const startPolling = useCallback((traceId: string) => {
    stopPolling();
    activeTraceId.current = traceId;
    const poll = async () => {
      if (activeTraceId.current !== traceId) return;
      try {
        const status = await api<IssueResponse>(`/credential/${traceId}`);
        setIssueResult(status);
        if (status.spans?.length) setSpans(status.spans);
        if (status.triage_decisions?.length) setTriage(status.triage_decisions);

        if (!status.in_progress && !status.paused) {
          // Pipeline finished (done or hard-escalated)
          setInFlight(false);
          stopPolling();
          void refreshTraces();
        }
        // If paused: keep polling so we catch the resume
      } catch {
        /* service restarting — keep polling */
      }
    };
    pollRef.current = setInterval(() => void poll(), 1500);
    void poll();
  }, [stopPolling, refreshTraces]);

  useEffect(() => {
    void refreshTraces();
    const interval = setInterval(() => {
      void refreshTraces();
    }, 3000);
    return () => clearInterval(interval);
  }, [refreshTraces]);

  useEffect(() => {
    if (selectedId && selectedId !== activeTraceId.current) {
      void loadTraceDetail(selectedId);
    }
  }, [selectedId, loadTraceDetail]);

  // Cleanup polling on unmount
  useEffect(() => () => stopPolling(), [stopPolling]);

  const handleIssue = async (req: IssueRequest, scenarioId?: string) => {
    setInFlight(true);
    setError(null);
    setIssueResult(null);
    setSpans([]);
    setTriage([]);
    setActiveScenarioId(scenarioId);

    try {
      // Reset scenario counters for transient failures
      if (
        scenarioId === 'transient-carrier' ||
        scenarioId === 'congested-rpc' ||
        scenarioId === 'rate-limited-rpc'
      ) {
        await Promise.all([
          fetch('http://127.0.0.1:4003/admin/reset', { method: 'POST' }).catch(() => undefined),
          fetch('http://127.0.0.1:4004/admin/reset', { method: 'POST' }).catch(() => undefined),
        ]);
      }

      // Fire-and-forget — returns { traceId, accepted: true } immediately
      const { traceId } = await api<{ traceId: string; accepted: true }>('/credential/issue', {
        method: 'POST',
        body: JSON.stringify(req),
      });

      setSelectedId(traceId);
      startPolling(traceId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
      setInFlight(false);
    }
  };

  const handleResumed = () => {
    // After resume, keep in-flight polling going until pipeline finishes
    setInFlight(true);
    if (activeTraceId.current) {
      startPolling(activeTraceId.current);
    }
  };

  const handleSelectTraceFromBulk = (traceId: string) => {
    setSelectedId(traceId);
    void (async () => {
      try {
        const status = await api<IssueResponse>(`/credential/${traceId}`);
        setIssueResult(status);
        if (status.spans?.length) setSpans(status.spans);
        if (status.triage_decisions?.length) setTriage(status.triage_decisions);
      } catch {
        void loadTraceDetail(traceId);
      }
    })();
  };

  return (
    <div className={styles.shell}>
      <header className={styles.topNav}>
        <div className={styles.logoGroup}>
          <div className={styles.logoBadge}>K3</div>
          <div className={styles.logoText}>
            <h1 className={styles.mainTitle}>Klefki credential issue</h1>
            <span className={styles.mainSubtitle}>
              Client-side OpenTelemetry · content triage · localhost only
            </span>
          </div>
        </div>

        <div className={styles.tabNav}>
          <button
            className={`${styles.tabBtn} ${tab === 'single' ? styles.activeTab : ''}`}
            onClick={() => setTab('single')}
          >
            Shop / scenarios
          </button>
          <button
            className={`${styles.tabBtn} ${tab === 'bulk' ? styles.activeTab : ''}`}
            onClick={() => setTab('bulk')}
          >
            AI Credential Agent
          </button>
        </div>

        <div className={styles.navRight}>
          <span className={styles.envTag}>localhost</span>
          <span className={`${styles.nodeTag} mono`}>:3000 / :5173</span>
        </div>
      </header>

      {error && (
        <div className={styles.globalError}>
          <span>{error}</span>
          <button onClick={() => setError(null)}>✕</button>
        </div>
      )}

      {tab === 'single' ? (
        <main className={styles.page}>
          <aside className={styles.col}>
            <ScenarioLauncher
              disabled={inFlight}
              activeScenarioId={activeScenarioId}
              onLaunch={(id, req) => void handleIssue(req, id)}
            />
            <CredentialIssueForm
              disabled={inFlight}
              onIssue={(req) => void handleIssue(req)}
            />
            <div className={styles.grow}>
              <TraceList
                traces={traces}
                selectedId={selectedId}
                onSelect={(id) => setSelectedId(id)}
                onRefresh={() => void refreshTraces()}
              />
            </div>
          </aside>

          <section className={styles.center}>
            {inFlight && issueResult?.current_step ? (
              <div className={styles.stepIndicator}>
                ISSUING — {issueResult.current_step}
                {issueResult.paused ? ' (PAUSED)' : ''}
              </div>
            ) : null}
            <PauseBanner issue={issueResult} onResumed={handleResumed} />
            <ServicePipeline issueResult={issueResult} inFlight={inFlight && !issueResult?.paused} />
            <AbortBanner triage={triage} />
            <div className={styles.centerScroll}>
              <SpanWaterfall spans={spans} />
              <TriageTimeline decisions={triage} />
              <LogViewer traceId={selectedId} />
            </div>
          </section>

          <aside className={styles.col}>
            <ServiceSwitch />
            <div className={styles.grow}>
              <InfraPanel />
            </div>
          </aside>
        </main>
      ) : (
        <main className={styles.agentPage}>
          <BulkUpload onSelectTrace={handleSelectTraceFromBulk} selectedTraceId={selectedId} />
        </main>
      )}
    </div>
  );
}
