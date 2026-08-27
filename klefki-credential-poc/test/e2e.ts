import { execSync, spawn, type ChildProcess } from 'node:child_process';
import axios from 'axios';
import {
  SCENARIOS,
  type IssueRequest,
  type IssueResponse,
  type SpanRecord,
} from '@klefki-poc/contracts';

const ROOT = process.cwd();
const DELAY = process.env.RETRY_DELAY_SECONDS ?? '0.05';

interface Expectation {
  id: string;
  templateCalls?: number;
  monarchaCalls?: number;
  notifyCalls?: number;
  onchainCalls?: number;
  templateAttempts?: number;
  monarchaAttempts?: number;
  notifyAttempts?: number;
  onchainAttempts?: number;
  templateDecision?: string;
  monarchaDecision?: string;
  notifyDecision?: string;
  onchainDecision?: string;
  notifyOk?: boolean;
  monarchaOk?: boolean;
  onchainOk?: boolean;
  happy?: boolean;
}

const EXPECTATIONS: Expectation[] = [
  {
    id: 'happy-path',
    happy: true,
    templateCalls: 1,
    monarchaCalls: 1,
    notifyCalls: 1,
    onchainCalls: 1,
    templateAttempts: 1,
    monarchaAttempts: 1,
    notifyAttempts: 1,
    onchainAttempts: 1,
  },
  {
    id: 'restricted-rpc',
    onchainCalls: 1,
    onchainAttempts: 1,
    onchainDecision: 'ABORT',
  },
  {
    id: 'congested-rpc',
    onchainCalls: 2,
    onchainAttempts: 2,
    onchainOk: true,
  },
  {
    id: 'rate-limited-rpc',
    onchainCalls: 2,
    onchainAttempts: 2,
    onchainOk: true,
  },
  {
    id: 'chain-down',
    onchainCalls: 3,
    onchainAttempts: 3,
    onchainDecision: 'ESCALATE_TO_HUMAN',
  },
  {
    id: 'transient-carrier',
    notifyCalls: 2,
    notifyAttempts: 2,
    notifyOk: true,
  },
  {
    id: 'fixable-amount',
    monarchaCalls: 2,
    monarchaAttempts: 2,
    monarchaOk: true,
  },
  {
    id: 'monarcha-decline',
    monarchaCalls: 1,
    monarchaAttempts: 1,
    monarchaDecision: 'ESCALATE_TO_HUMAN',
  },
  {
    id: 'template-retired',
    templateCalls: 1,
    templateAttempts: 1,
    templateDecision: 'ESCALATE_TO_HUMAN',
  },
  {
    id: 'attempt-cap',
    notifyCalls: 3,
    notifyAttempts: 3,
    notifyDecision: 'ESCALATE_TO_HUMAN',
  },
];

function scenarioRequest(id: string): IssueRequest {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`unknown scenario ${id}`);
  return s.request;
}

async function waitFor(url: string, timeoutMs = 45000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await axios.get(url, { timeout: 1000, validateStatus: () => true });
      if (res.status < 500) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timeout waiting for ${url}`);
}

function startProc(
  name: string,
  args: string[],
  extraEnv: NodeJS.ProcessEnv = {},
): ChildProcess {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const child = spawn(npx, ['tsx', '--tsconfig', 'tsconfig.json', ...args], {
    cwd: ROOT,
    env: {
      ...process.env,
      RETRY_DELAY_SECONDS: DELAY,
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });
  child.stdout?.on('data', (d: Buffer) => {
    process.stdout.write(`[${name}] ${d.toString()}`);
  });
  child.stderr?.on('data', (d: Buffer) => {
    process.stderr.write(`[${name}] ${d.toString()}`);
  });
  return child;
}

function stopProc(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
    } catch {
      child.kill('SIGTERM');
    }
  } else {
    child.kill('SIGTERM');
  }
}

function countSpans(spans: SpanRecord[], service: string): number {
  return spans.filter(
    (s) =>
      s.service === service &&
      /POST/i.test(s.endpoint) &&
      !/credential\/issue/i.test(s.endpoint),
  ).length;
}

function step(result: IssueResponse, service: string) {
  return result.steps.find((s) => s.service === service);
}

let failures = 0;

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failures += 1;
    console.error(`  FAIL: ${msg}`);
  } else {
    console.log(`  ok: ${msg}`);
  }
}

async function resetDownstream(): Promise<void> {
  await axios.post('http://127.0.0.1:4003/admin/reset').catch(() => undefined);
  await axios.post('http://127.0.0.1:4004/admin/reset').catch(() => undefined);
}

async function postIssue(base: string, body: IssueRequest): Promise<IssueResponse> {
  const res = await axios.post(`${base}/credential/issue`, body, { timeout: 30000 });
  return res.data as IssueResponse;
}

async function runScenario(base: string, exp: Expectation): Promise<void> {
  await resetDownstream();
  const req = scenarioRequest(exp.id);
  console.log(`\n== ${exp.id} ==`);
  const result = await postIssue(base, req);
  const detail = (
    await axios.get(`${base}/traces/${result.traceId}`)
  ).data as { spans: SpanRecord[]; triage_decisions: IssueResponse['triage_decisions'] };
  const spans = detail.spans.length ? detail.spans : result.spans;
  const triage = detail.triage_decisions.length
    ? detail.triage_decisions
    : result.triage_decisions;

  const tmpl = step(result, 'template-service');
  const mon = step(result, 'monarcha-service');
  const ntf = step(result, 'notify-service');
  const chn = step(result, 'onchain-service');

  console.log(
    `  trace ${result.traceId}\n  template=${tmpl?.ok}/${tmpl?.attempts}/${tmpl?.finalDecision ?? '-'}` +
      ` monarcha=${mon?.ok}/${mon?.attempts}/${mon?.finalDecision ?? '-'}` +
      ` notify=${ntf?.ok}/${ntf?.attempts}/${ntf?.finalDecision ?? '-'}` +
      ` onchain=${chn?.ok}/${chn?.attempts}/${chn?.finalDecision ?? '-'}`,
  );

  const checkCalls = (service: string, expected?: number) => {
    if (expected === undefined) return;
    const n = countSpans(spans, service);
    assert(n === expected, `${service} span count ${n} === ${expected}`);
  };
  checkCalls('template-service', exp.templateCalls);
  checkCalls('monarcha-service', exp.monarchaCalls);
  checkCalls('notify-service', exp.notifyCalls);
  checkCalls('onchain-service', exp.onchainCalls);

  if (exp.templateAttempts) assert(tmpl?.attempts === exp.templateAttempts, `template attempts ${tmpl?.attempts}`);
  if (exp.monarchaAttempts) assert(mon?.attempts === exp.monarchaAttempts, `monarcha attempts ${mon?.attempts}`);
  if (exp.notifyAttempts) assert(ntf?.attempts === exp.notifyAttempts, `notify attempts ${ntf?.attempts}`);
  if (exp.onchainAttempts) assert(chn?.attempts === exp.onchainAttempts, `onchain attempts ${chn?.attempts}`);
  if (exp.templateDecision) assert(tmpl?.finalDecision === exp.templateDecision, `template ${tmpl?.finalDecision}`);
  if (exp.monarchaDecision) assert(mon?.finalDecision === exp.monarchaDecision, `monarcha ${mon?.finalDecision}`);
  if (exp.notifyDecision) assert(ntf?.finalDecision === exp.notifyDecision, `notify ${ntf?.finalDecision}`);
  if (exp.onchainDecision) assert(chn?.finalDecision === exp.onchainDecision, `onchain ${chn?.finalDecision}`);
  if (exp.notifyOk) assert(ntf?.ok === true, 'notify eventually succeeded');
  if (exp.monarchaOk) assert(mon?.ok === true, 'monarcha eventually succeeded');
  if (exp.onchainOk) assert(chn?.ok === true, 'onchain eventually succeeded');

  if (exp.happy) {
    assert(tmpl?.ok === true && mon?.ok === true && ntf?.ok === true && chn?.ok === true, 'all steps ok');
    assert(triage.length === 0, `happy path triage_decisions empty (got ${triage.length})`);
  }

  if (exp.id === 'restricted-rpc') {
    const abort = triage.find((d) => d.action === 'ABORT');
    assert(abort?.attempt_number === 1, 'ABORT logged on attempt_number 1');
    assert(abort?.action === 'ABORT', 'ABORT present');
  }

  if (exp.id === 'fixable-amount') {
    const retry = triage.find((d) => d.action === 'RETRY_WITH_FIX');
    assert(retry?.action === 'RETRY_WITH_FIX', 'RETRY_WITH_FIX present');
  }

  if (exp.id === 'chain-down') {
    assert(
      !triage.some((d) => d.action === 'ABORT'),
      'chain-down never ABORTs',
    );
  }
}

async function capIndependence(): Promise<void> {
  for (const cap of ['3', '10']) {
    const port = cap === '3' ? '3010' : '3011';
    console.log(`\n== restricted-rpc ATTEMPT_CAP=${cap} on :${port} ==`);
    const child = startProc(
      `main-cap-${cap}`,
      ['apps/main-service/src/main.ts'],
      { PORT: port, ATTEMPT_CAP: cap, RETRY_DELAY_SECONDS: DELAY },
    );
    try {
      await waitFor(`http://127.0.0.1:${port}/health`);
      await resetDownstream();
      const result = await postIssue(
        `http://127.0.0.1:${port}`,
        scenarioRequest('restricted-rpc'),
      );
      const detail = (
        await axios.get(`http://127.0.0.1:${port}/traces/${result.traceId}`)
      ).data as { spans: SpanRecord[]; triage_decisions: IssueResponse['triage_decisions'] };
      const chainSpans = countSpans(detail.spans, 'onchain-service');
      const chn = step(result, 'onchain-service');
      const abort = result.triage_decisions.find((d) => d.action === 'ABORT');
      assert(chainSpans === 1, `cap=${cap} onchain spans === 1 (got ${chainSpans})`);
      assert(chn?.attempts === 1, `cap=${cap} attempts === 1`);
      assert(abort?.attempt_number === 1, `cap=${cap} triage attempt_number === 1`);
      assert(chn?.finalDecision === 'ABORT', `cap=${cap} ABORT`);
    } finally {
      stopProc(child);
    }
  }
}

async function main(): Promise<void> {
  const children: ChildProcess[] = [];
  const already = await axios
    .get('http://127.0.0.1:3000/health')
    .then((r) => (r.data as { app?: string }).app === 'klefki-credential-poc')
    .catch(() => false);

  if (!already) {
    children.push(startProc('tmpl', ['apps/template-service/src/main.ts']));
    children.push(startProc('mon', ['apps/monarcha-service/src/main.ts']));
    children.push(startProc('ntf', ['apps/notify-service/src/main.ts']));
    children.push(startProc('chn', ['apps/onchain-service/src/main.ts']));
    children.push(
      startProc('main', ['apps/main-service/src/main.ts'], {
        RETRY_DELAY_SECONDS: DELAY,
        ATTEMPT_CAP: '3',
      }),
    );
    await waitFor('http://127.0.0.1:4001/health');
    await waitFor('http://127.0.0.1:4002/health');
    await waitFor('http://127.0.0.1:4003/health');
    await waitFor('http://127.0.0.1:4004/health');
    await waitFor('http://127.0.0.1:3000/health');
  } else {
    console.log('Using already-running klefki-credential-poc services');
  }

  try {
    for (const exp of EXPECTATIONS) {
      await runScenario('http://127.0.0.1:3000', exp);
    }
    await capIndependence();
  } finally {
    for (const c of children) stopProc(c);
  }

  if (failures > 0) {
    console.error(`\n${failures} assertion(s) failed`);
    process.exit(1);
  }
  console.log('\nAll e2e scenarios passed');
  process.exit(0);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
