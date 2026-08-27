import React, { useMemo, useState } from 'react';
import {
  rectifyStudentRecords,
  VALID_WALLET,
  type IssueRequest,
  type IssueResponse,
  type RectifiedStudentRecord,
  type StepResult,
  type StudentUploadRecord,
  type TriageLogRecord,
} from '@klefki-poc/contracts';
import { issueCredential } from '../lib';
import styles from './BulkUpload.module.css';

type Phase = 'template' | 'upload' | 'process' | 'report';
type Filter = 'all' | 'success' | 'pending' | 'failed';

interface Exec {
  status: 'idle' | 'processing' | 'success' | 'retried' | 'escalated' | 'aborted' | 'failed';
  statusText?: string;
  traceId?: string;
  steps?: StepResult[];
  triage?: TriageLogRecord[];
  error?: string;
  durationMs?: number;
  insights?: string[];
}

interface Props {
  onSelectTrace: (traceId: string) => void;
  selectedTraceId?: string | null;
}

const SAMPLE_CSV_DATA = `Student Name,Date of Birth,Age,Email Address,Department,Wallet Address
Rahul Sharma,14-05-2002,22,rahul.sharma@gamil.com,Computer Science,0x71C7656EC7ab88b098defB751B7401B5f6d8976F
Priya Patel,21-08-2003,21,priya.patel@yhoo.com,Information Technology,0x2546BcD3c84621e976D8185a91A922aE77304279
Aarav Gupta,03-11-2001,23,aarav.gupta@outlok.com,Electronics & Communication,rate-limited-wallet
Sneha Verma,18-02-2002,22,sneha.verma@hotmial.cmo,Mechanical Engineering,congested-rpc-wallet
Vikram Singh,09-04-2003,21,vikram.singh@gmail.com,Electrical Engineering,0x78731D3Ca6b7E34aC0F824c42a7cC18A495cabaB
Ananya Iyer,25-09-2002,22,ananya.iyer@gmial.com,Biotechnology,0x5c6B0f7Bf3E7ce046039Bd8FABdfD3f9F5021678
Karan Mehta,11-12-2001,23,karan.mehta@yaho.co,Civil Engineering,chain-down-wallet
Divya Nair,30-01-2003,21,divya.nair@outlook.con,Chemical Engineering,0x17F6AD8Ef982297579C203069C1DbfFE4348c372
Rohan Desai,19-07-2002,22,rohan.desai@icld.com,Aerospace Engineering,0x03C6FcED478cBbC9a4FAB34eF9f41531386d0f4C
Pooja Kulkarni,05-06-2001,23,pooja.kulkarni@yahoo.com,Computer Science,0x1aE0EA34a72D944a8C7603FfB3eC30a6669E454C`;

const TEMPLATES = [
  { id: 'tmpl-classic-diploma', title: 'Classic Diploma', version: 'National ID v2.1' },
  { id: 'tmpl-workshop-cert', title: 'Workshop Cert', version: 'Workshop v1.0' },
];

const WORKFLOW = [
  { key: 'template-service', label: 'Holder verified' },
  { key: 'monarcha-service', label: 'Active Status Checked' },
  { key: 'onchain-service', label: 'Wallet Created' },
  { key: 'notify-service', label: 'Issue Credential' },
  { key: 'report', label: 'Report Generation' },
] as const;

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function parseCsv(text: string, templateId: string): StudentUploadRecord[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= 1) return [];
  const headers = lines[0]!.split(',').map((h) => h.trim().toLowerCase().replace(/[\s_-]+/g, ''));
  const nameIdx = headers.findIndex((h) => h.includes('name') || h.includes('student'));
  const emailIdx = headers.findIndex((h) => h.includes('email') || h.includes('mail'));
  const dobIdx = headers.findIndex((h) => h.includes('dob') || h.includes('birth') || h.includes('date'));
  const ageIdx = headers.findIndex((h) => h.includes('age'));
  const deptIdx = headers.findIndex((h) => h.includes('dept') || h.includes('department'));
  const walletIdx = headers.findIndex((h) => h.includes('wallet'));
  const parsed: StudentUploadRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]!.split(',').map((c) => c.trim());
    if (cols.length < 2) continue;
    const emailAddress = emailIdx >= 0 ? cols[emailIdx] || '' : cols[1] || '';
    if (!emailAddress) continue;
    parsed.push({
      id: `st-${i}-${Date.now()}`,
      studentName: nameIdx >= 0 ? cols[nameIdx] || `Holder ${i}` : cols[0] || `Holder ${i}`,
      emailAddress,
      dob: dobIdx >= 0 ? cols[dobIdx] : '',
      age: ageIdx >= 0 ? cols[ageIdx] : '',
      dept: deptIdx >= 0 ? cols[deptIdx] : '',
      walletAddress: (walletIdx >= 0 ? cols[walletIdx] : VALID_WALLET) || VALID_WALLET,
      credentialTemplateId: templateId,
    });
  }
  return parsed;
}

function failingStep(exec?: Exec): StepResult | undefined {
  return exec?.steps?.find((s) => !s.ok);
}

function lastTriage(exec?: Exec, service?: string): TriageLogRecord | undefined {
  const list = exec?.triage ?? [];
  const scoped = service ? list.filter((d) => d.service === service) : list;
  return scoped[scoped.length - 1] ?? list[list.length - 1];
}

function problemText(exec?: Exec): string {
  if (!exec || exec.status === 'idle' || exec.status === 'processing') return '—';
  if (exec.status === 'success' || exec.status === 'retried') return 'None';
  const fail = failingStep(exec);
  const triage = lastTriage(exec, fail?.service);
  const whatBroke = fail
    ? `${fail.service} returned HTTP ${fail.status_code ?? '?'}: ${fail.error_message || triage?.error_message || 'no message'}`
    : exec.error || 'Unknown failure';
  const decision = triage?.reason ? `Decision: ${triage.reason}` : '';
  return [whatBroke, decision].filter(Boolean).join(' | ');
}

function classify(exec?: Exec) {
  const st = exec?.status ?? 'idle';
  const onchain = exec?.steps?.find((s) => s.service === 'onchain-service');
  const monarcha = exec?.steps?.find((s) => s.service === 'monarcha-service');
  const fail = failingStep(exec);
  const triage = lastTriage(exec, fail?.service);
  const ok = st === 'success' || st === 'retried';
  const failed = st === 'failed' || st === 'escalated' || st === 'aborted';
  return {
    bucket: (st === 'processing' || st === 'idle' ? 'pending' : failed ? 'failed' : 'success') as Filter,
    resultLabel: ok ? 'Success' : failed ? 'Failed' : 'Pending',
    resultKind: ok ? 'ok' : failed ? 'bad' : 'wait',
    holderStatus: ok ? (st === 'retried' ? 'Reactivated' : 'Active') : failed ? 'Inactive' : 'New holder',
    walletStatus: onchain?.ok ? (st === 'retried' ? 'Created' : 'Exists') : failed ? 'Not Created' : 'Not Created',
    credential: monarcha?.ok ? 'Issued' : failed ? 'Failed' : 'Pending',
    rowBadge: ok ? (st === 'retried' ? 'Wallet Email' : 'Issued') : failed ? 'Failed' : 'Invite',
    aiDecision: ok ? 'Verified' : failed ? (fail?.finalDecision || triage?.action || 'Triage') : '—',
    problem: problemText(exec),
  };
}

function insightFor(name: string, exec: Exec): string[] {
  if (exec.status === 'processing') {
    return [`Processing workflow steps for ${name}.`, 'The AI is handling this automatically.'];
  }
  if (exec.status === 'success' || exec.status === 'retried') {
    return [
      `All workflow steps for ${name} have been completed successfully.`,
      exec.status === 'retried'
        ? 'A transient error was retried from real service content, then the credential was issued.'
        : 'The credential has been issued and the execution log has been updated.',
    ];
  }
  if (exec.status === 'aborted') {
    return [
      `Issuance for ${name} was stopped immediately (restricted / forbidden RPC).`,
      'Retrying would not help and may worsen the block.',
    ];
  }
  if (exec.status === 'escalated') {
    return [
      `Issuance for ${name} was escalated — the agent will not retry this path.`,
      problemText(exec),
    ];
  }
  return [`Request for ${name} did not complete.`, problemText(exec)];
}

export const BulkUpload: React.FC<Props> = ({ onSelectTrace, selectedTraceId }) => {
  const [phase, setPhase] = useState<Phase>('template');
  const [templateId, setTemplateId] = useState('tmpl-classic-diploma');
  const [students, setStudents] = useState<RectifiedStudentRecord[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [execMap, setExecMap] = useState<Record<string, Exec>>({});
  const [batchId, setBatchId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const [endedAt, setEndedAt] = useState<Date | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState<string | null>(null);
  const [viewIndex, setViewIndex] = useState(0);

  const selected = students.filter((s) => s.selected !== false);
  const template = TEMPLATES.find((t) => t.id === templateId)!;

  const counts = useMemo(() => {
    let success = 0;
    let pending = 0;
    let failed = 0;
    for (const s of selected) {
      const b = classify(execMap[s.id!]).bucket;
      if (b === 'success') success += 1;
      else if (b === 'failed') failed += 1;
      else pending += 1;
    }
    return { success, pending, failed, total: selected.length };
  }, [execMap, selected]);

  const doneCount = counts.success + counts.failed;
  const pct = counts.total ? Math.round((doneCount / counts.total) * 100) : 0;
  const current = selected[isProcessing ? currentIndex : viewIndex] ?? selected[0];
  const currentExec = current ? execMap[current.id!] : undefined;

  const loadCsv = (text: string, name: string) => {
    const rows = parseCsv(text, templateId);
    if (!rows.length) {
      setError('CSV must include a header and at least one email.');
      return;
    }
    setStudents(rectifyStudentRecords(rows));
    setFileName(name);
    setExecMap({});
    setBatchId(null);
    setEndedAt(null);
    setStartedAt(null);
    setError(null);
    setPhase('upload');
  };

  const runBatch = async () => {
    if (!selected.length) {
      setError('Upload holders before processing.');
      return;
    }
    setPhase('process');
    setIsProcessing(true);
    setError(null);
    setStartedAt(new Date());
    setEndedAt(null);
    const id = `KLF-RUN-${Date.now().toString(36).toUpperCase()}`;
    setBatchId(id);
    await Promise.all([
      fetch('http://127.0.0.1:4003/admin/reset', { method: 'POST' }).catch(() => undefined),
      fetch('http://127.0.0.1:4004/admin/reset', { method: 'POST' }).catch(() => undefined),
    ]);
    const next: Record<string, Exec> = { ...execMap };

    for (let i = 0; i < selected.length; i++) {
      const student = selected[i]!;
      setCurrentIndex(i);
      setViewIndex(i);
      next[student.id!] = { status: 'processing', statusText: 'Processing…' };
      setExecMap({ ...next });

      const email = student.rectifiedEmail || student.emailAddress;
      const issueReq: IssueRequest = {
        batchId: id,
        credentialTemplateId: student.credentialTemplateId || templateId,
        amount: 25,
        holderEmail: email,
        notifyChannel: 'email',
        recipient: email,
        orderId: `${id}-${i + 1}`,
        walletAddress: student.walletAddress || VALID_WALLET,
        mintVc: true,
      };

      try {
        const issueRes: IssueResponse = await issueCredential(issueReq);
        const allOk = issueRes.steps.every((s) => s.ok);
        const hasAbort = issueRes.steps.some((s) => s.finalDecision === 'ABORT');
        const hasEscalate = issueRes.steps.some((s) => s.finalDecision === 'ESCALATE_TO_HUMAN');
        const hasRetry = issueRes.triage_decisions?.some(
          (d) => d.action === 'RETRY_AS_IS' || d.action === 'RETRY_WITH_FIX',
        );
        let status: Exec['status'] = 'success';
        if (hasAbort) status = 'aborted';
        else if (hasEscalate) status = 'escalated';
        else if (allOk && hasRetry) status = 'retried';
        else if (!allOk) status = 'failed';
        const row: Exec = {
          status,
          traceId: issueRes.traceId,
          steps: issueRes.steps,
          triage: issueRes.triage_decisions,
          durationMs: 0,
        };
        row.insights = insightFor(student.studentName, row);
        next[student.id!] = row;
        setExecMap({ ...next });
        onSelectTrace(issueRes.traceId);
      } catch (err: unknown) {
        const row: Exec = {
          status: 'failed',
          error: err instanceof Error ? err.message : String(err),
        };
        row.insights = insightFor(student.studentName, row);
        next[student.id!] = row;
        setExecMap({ ...next });
      }
    }

    setIsProcessing(false);
    setEndedAt(new Date());
    setPhase('report');
  };

  const filtered = selected.filter((s) => {
    if (filter === 'all') return true;
    return classify(execMap[s.id!]).bucket === filter;
  });

  const elapsed = (() => {
    if (!startedAt) return '—';
    const end = endedAt ?? new Date();
    const sec = Math.max(0, Math.round((end.getTime() - startedAt.getTime()) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m ? `${m}Mins ${s}Sec` : `${s}Sec`;
  })();

  const phaseIndex = { template: 0, upload: 1, process: 2, report: 3 }[phase];

  return (
    <div className={styles.agent}>
      <header className={styles.hero}>
        <div>
          <div className={styles.heroTitleRow}>
            <h1>AI Credential Agent</h1>
            <span className={styles.aiPill}>✦ AI-Powered</span>
          </div>
          <p className={styles.heroLead}>
            The agent processes each user — creating accounts, checking wallet status, and issuing
            credentials.
          </p>
        </div>
      </header>

      <ol className={styles.stepper}>
        {(['template', 'upload', 'process', 'report'] as Phase[]).map((p, i) => (
          <li key={p} className={`${styles.step} ${i <= phaseIndex ? styles.stepOn : ''}`}>
            <button
              type="button"
              className={styles.stepBtn}
              onClick={() => {
                if (p === 'report') {
                  if (endedAt && Object.keys(execMap).length > 0) setPhase('report');
                  return;
                }
                if (i <= phaseIndex || (p === 'upload' && students.length)) {
                  setPhase(p);
                }
              }}
            >
              <span className={styles.stepDot}>{i < phaseIndex ? '✓' : i === phaseIndex ? '●' : ''}</span>
              {p}
            </button>
            {i < 3 ? <span className={styles.stepLine} /> : null}
          </li>
        ))}
      </ol>

      {error ? <div className={styles.error}>{error}</div> : null}

      {phase === 'template' && (
        <section className={styles.card}>
          <h2>Credential template</h2>
          <p className={styles.muted}>Choose the template the agent will issue against.</p>
          <div className={styles.templateGrid}>
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`${styles.templateCard} ${templateId === t.id ? styles.templateOn : ''}`}
                onClick={() => setTemplateId(t.id)}
              >
                <strong>{t.title}</strong>
                <span>{t.version}</span>
              </button>
            ))}
          </div>
          <button type="button" className={styles.primary} onClick={() => setPhase('upload')}>
            Continue to upload
          </button>
        </section>
      )}

      {phase === 'upload' && (
        <section className={styles.card}>
          <h2>Upload holders</h2>
          <p className={styles.muted}>CSV with name, email, department, and wallet address.</p>
          <div className={styles.uploadRow}>
            <button type="button" className={styles.primary} onClick={() => loadCsv(SAMPLE_CSV_DATA, 'students_sample.csv')}>
              Load sample CSV
            </button>
            <label className={styles.ghost}>
              Choose file
              <input
                type="file"
                accept=".csv,.txt"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = (ev) => loadCsv(String(ev.target?.result ?? ''), file.name);
                  reader.readAsText(file);
                }}
              />
            </label>
          </div>
          {fileName ? <p className={styles.fileHint}>Loaded: {fileName} · {students.length} holders</p> : null}
          {students.length > 0 ? (
            <ul className={styles.previewList}>
              {students.map((s) => (
                <li key={s.id}>
                  <strong>{s.studentName}</strong>
                  <span>{s.rectifiedEmail}</span>
                  {s.isRectified ? <em>email rectified</em> : null}
                </li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            className={styles.primary}
            disabled={!students.length}
            onClick={() => void runBatch()}
          >
            Process {students.length || ''} holders
          </button>
        </section>
      )}

      {(phase === 'process' || (phase === 'report' && isProcessing)) && (
        <>
          <section className={styles.progressCard}>
            <div className={styles.progressCopy}>
              <strong>Processing {pct}%</strong>
              <span>
                {doneCount} of {counts.total} holders completed
              </span>
              <div className={styles.bar}>
                <div className={styles.barFill} style={{ width: `${pct}%` }} />
              </div>
            </div>
            <div className={styles.statRow}>
              <div className={`${styles.stat} ${styles.statOk}`}>{counts.success}<small>Successful</small></div>
              <div className={`${styles.stat} ${styles.statWait}`}>{counts.pending}<small>Pending</small></div>
              <div className={`${styles.stat} ${styles.statBad}`}>{counts.failed}<small>Failed</small></div>
            </div>
          </section>

          <section className={styles.card}>
            <ul className={styles.holderList}>
              {selected.map((s, i) => {
                const ex = execMap[s.id!];
                const c = classify(ex);
                return (
                  <li
                    key={s.id}
                    className={i === (isProcessing ? currentIndex : viewIndex) ? styles.holderOn : ''}
                    onClick={() => {
                      setViewIndex(i);
                      if (ex?.traceId) onSelectTrace(ex.traceId);
                    }}
                  >
                    <div>
                      <strong>{s.studentName}</strong>
                      <span>{s.rectifiedEmail}</span>
                    </div>
                    <span className={`${styles.pill} ${styles[`pill_${c.resultKind}`]}`}>
                      {ex?.status === 'processing' ? 'Processing' : c.rowBadge}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {current ? (
            <section className={styles.processGrid}>
              <article className={styles.card}>
                <div className={styles.nowHead}>
                  <h2>Current Processing</h2>
                  <span>
                    Holder {Math.min(viewIndex, selected.length - 1) + 1} of {selected.length}
                  </span>
                </div>
                <div className={styles.nowBody}>
                  <div className={styles.person}>
                    <div className={styles.avatar}>{initials(current.studentName)}</div>
                    <div>
                      <strong>{current.studentName}</strong>
                      <span>{current.rectifiedEmail}</span>
                    </div>
                  </div>
                  <div className={styles.ringWrap}>
                    <svg viewBox="0 0 36 36" className={styles.ring}>
                      <path
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke="#e5eef5"
                        strokeWidth="3"
                      />
                      <path
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        fill="none"
                        stroke="#0b3d6e"
                        strokeWidth="3"
                        strokeDasharray={`${currentExec?.status === 'processing' ? 55 : pct}, 100`}
                      />
                      <text x="18" y="20.5" textAnchor="middle" className={styles.ringText}>
                        {currentExec?.status === 'processing' ? '…' : `${pct}%`}
                      </text>
                    </svg>
                  </div>
                  <div className={styles.times}>
                    <div>
                      <span>est. Remaining</span>
                      <strong>{isProcessing ? '—' : '0:00'}</strong>
                    </div>
                    <div>
                      <span>Time Elapsed</span>
                      <strong>{elapsed}</strong>
                    </div>
                  </div>
                </div>
                <h3 className={styles.wfLabel}>Workflow steps</h3>
                <ul className={styles.wf}>
                  {WORKFLOW.map((step) => {
                    const svc = currentExec?.steps?.find((s) => s.service === step.key);
                    const done =
                      step.key === 'report'
                        ? currentExec && currentExec.status !== 'processing' && currentExec.status !== 'idle'
                        : svc?.ok === true;
                    const fail = svc && !svc.ok;
                    return (
                      <li key={step.key} className={done ? styles.wfOk : fail ? styles.wfBad : styles.wfWait}>
                        <span>{done ? '✓' : fail ? '✕' : '○'}</span>
                        {step.label}
                      </li>
                    );
                  })}
                </ul>
                <div className={styles.pager}>
                  <button type="button" onClick={() => setViewIndex((n) => Math.max(0, n - 1))} disabled={viewIndex <= 0}>
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewIndex((n) => Math.min(selected.length - 1, n + 1))}
                    disabled={viewIndex >= selected.length - 1}
                  >
                    ›
                  </button>
                </div>
              </article>

              <article className={styles.insight}>
                <div className={styles.insightHead}>
                  <div>
                    <span className={styles.insightKicker}>AI Insights</span>
                    <strong>Decision Engine</strong>
                  </div>
                  <span className={`${styles.pill} ${styles.pill_ok}`}>
                    {classify(currentExec).bucket === 'success' ? 'Holder Complete' : classify(currentExec).bucket === 'failed' ? 'Needs review' : 'In progress'}
                  </span>
                </div>
                <ul>
                  {(currentExec?.insights ?? ['Waiting for the next holder.']).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {classify(currentExec).credential === 'Issued' ? (
                  <span className={`${styles.pill} ${styles.pill_ok}`}>Credential Issued</span>
                ) : null}
                <div className={styles.insightFoot}>
                  <span>Current status</span>
                  <strong className={classify(currentExec).bucket === 'failed' ? styles.bad : styles.good}>
                    {classify(currentExec).resultLabel === 'Success' ? 'Complete' : classify(currentExec).resultLabel}
                  </strong>
                  <div className={styles.autoNote}>
                    {classify(currentExec).bucket === 'failed'
                      ? `Human review: ${classify(currentExec).problem}`
                      : 'No user action required — the agent is handling this automatically'}
                  </div>
                </div>
              </article>
            </section>
          ) : null}
        </>
      )}

      {phase === 'report' && !isProcessing && (
        <>
          <section className={styles.card}>
            <div className={styles.reportHead}>
              <div>
                <h2>
                  AI Execution Report <span className={`${styles.pill} ${styles.pill_ok}`}>Completed</span>
                </h2>
                <p className={styles.muted}>
                  The AI Credential Agent has completed the credential issuance workflow.
                </p>
              </div>
            </div>
            <div className={styles.runStatus}>
              <div>
                <span className={styles.good}>AI run status</span>
                <h3>Completed Successfully</h3>
                <p>All automated steps executed without blocking the batch.</p>
              </div>
              <div className={styles.reportId}>
                Batch ID
                <strong className={styles.monoId}>{batchId}</strong>
              </div>
            </div>
            <dl className={styles.metaGrid}>
              <div>
                <dt>Credential template</dt>
                <dd>{template.title}</dd>
              </div>
              <div>
                <dt>Processing started</dt>
                <dd>{startedAt?.toLocaleTimeString() ?? '—'}</dd>
              </div>
              <div>
                <dt>Processing completed</dt>
                <dd>{endedAt?.toLocaleTimeString() ?? '—'}</dd>
              </div>
              <div>
                <dt>Total processing time</dt>
                <dd>{elapsed}</dd>
              </div>
              <div>
                <dt>AI agent version</dt>
                <dd>Version 2.0</dd>
              </div>
              <div>
                <dt>Total holders</dt>
                <dd>{counts.total} Holders</dd>
              </div>
            </dl>
          </section>

          <section className={styles.card}>
            <div className={styles.tableHead}>
              <h2>
                Detailed Processing Results <span className={styles.countChip}>{filtered.length} Holders</span>
              </h2>
              <div className={styles.filters}>
                {(['all', 'success', 'pending', 'failed'] as Filter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={filter === f ? styles.filterOn : styles.filter}
                    onClick={() => setFilter(f)}
                  >
                    {f === 'all' ? 'All' : f === 'success' ? `Success (${counts.success})` : f === 'pending' ? `Pending (${counts.pending})` : `Failed (${counts.failed})`}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Holder</th>
                    <th>Email</th>
                    <th>Holder status</th>
                    <th>Wallet status</th>
                    <th>Credential</th>
                    <th>AI decision</th>
                    <th>Problem</th>
                    <th>Trace ID</th>
                    <th>Batch ID</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => {
                    const ex = execMap[s.id!];
                    const c = classify(ex);
                    return (
                      <tr
                        key={s.id}
                        className={ex?.traceId === selectedTraceId ? styles.rowOn : ''}
                        onClick={() => {
                          if (ex?.traceId) onSelectTrace(ex.traceId);
                        }}
                      >
                        <td>{s.studentName}</td>
                        <td>{s.rectifiedEmail}</td>
                        <td>
                          <span className={`${styles.pill} ${styles[`pill_${c.resultKind}`]}`}>{c.holderStatus}</span>
                        </td>
                        <td>
                          <span className={`${styles.pill} ${styles[`pill_${c.walletStatus === 'Not Created' ? 'wait' : 'ok'}`]}`}>
                            {c.walletStatus}
                          </span>
                        </td>
                        <td>
                          <span className={`${styles.pill} ${styles[`pill_${c.credential === 'Issued' ? 'ok' : c.credential === 'Failed' ? 'bad' : 'wait'}`]}`}>
                            {c.credential}
                          </span>
                        </td>
                        <td>
                          <div className={styles.decisionCell}>
                            <strong>{c.aiDecision}</strong>
                          </div>
                        </td>
                        <td className={styles.problemCell} title={c.problem}>
                          {c.problem}
                        </td>
                        <td className={styles.monoId} title={ex?.traceId}>
                          {ex?.traceId ?? '—'}
                        </td>
                        <td className={styles.monoId}>{batchId ?? '—'}</td>
                        <td>
                          <span className={`${styles.pill} ${styles[`pill_${c.resultKind}`]}`}>{c.resultLabel}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
