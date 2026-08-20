import { spawn, type ChildProcess } from 'node:child_process';
import { SCENARIOS, type CheckoutRequest, type CheckoutResponse, type SpanRecord } from '@otel-poc/contracts';

const ROOT = process.cwd();
const DELAY = process.env.RETRY_DELAY_SECONDS ?? '1';

interface Expectation {
  id: string;
  chainCalls?: number;
  paymentCalls?: number;
  notificationCalls?: number;
  inventoryCalls?: number;
  chainDecision?: string;
  paymentDecision?: string;
  notificationDecision?: string;
  inventoryDecision?: string;
  notificationOk?: boolean;
  paymentOk?: boolean;
  paymentAttempts?: number;
  chainAttempts?: number;
  notificationAttempts?: number;
  inventoryAttempts?: number;
}

const EXPECTATIONS: Expectation[] = [
  {
    id: 'happy-path',
    inventoryCalls: 1,
    paymentCalls: 1,
    notificationCalls: 1,
    chainCalls: 1,
    inventoryAttempts: 1,
    paymentAttempts: 1,
    notificationAttempts: 1,
    chainAttempts: 1,
  },
  {
    id: 'restricted-rpc',
    chainCalls: 1,
    chainAttempts: 1,
    chainDecision: 'ABORT',
  },
  {
    id: 'congested-rpc',
    chainCalls: 3,
    chainAttempts: 3,
    chainDecision: 'ESCALATE_TO_HUMAN',
  },
  {
    id: 'greylist-mail',
    notificationCalls: 2,
    notificationAttempts: 2,
    notificationOk: true,
  },
  {
    id: 'fixable-amount',
    paymentCalls: 2,
    paymentAttempts: 2,
    paymentOk: true,
  },
  {
    id: 'card-decline',
    paymentCalls: 1,
    paymentAttempts: 1,
    paymentDecision: 'ESCALATE_TO_HUMAN',
    notificationCalls: 0,
    chainCalls: 0,
  },
  {
    id: 'stock-shortage',
    inventoryCalls: 1,
    inventoryAttempts: 1,
    inventoryDecision: 'ESCALATE_TO_HUMAN',
    paymentCalls: 0,
    notificationCalls: 0,
    chainCalls: 0,
  },
  {
    id: 'attempt-cap',
    notificationCalls: 3,
    notificationAttempts: 3,
    notificationDecision: 'ESCALATE_TO_HUMAN',
    chainCalls: 0,
  },
];

function scenarioRequest(id: string): CheckoutRequest {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`unknown scenario ${id}`);
  return s.request;
}

async function waitFor(url: string, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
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
  const child = spawn('npx', ['tsx', '--tsconfig', 'tsconfig.json', ...args], {
    cwd: ROOT,
    env: {
      ...process.env,
      RETRY_DELAY_SECONDS: DELAY,
      STEP_PAUSE_SECONDS: '0',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (d: Buffer) => {
    process.stdout.write(`[${name}] ${d.toString()}`);
  });
  child.stderr?.on('data', (d: Buffer) => {
    process.stderr.write(`[${name}] ${d.toString()}`);
  });
  return child;
}

async function postCheckout(base: string, body: CheckoutRequest): Promise<CheckoutResponse> {
  const res = await fetch(`${base}/checkout`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`checkout ${res.status}: ${await res.text()}`);
  }
  const started = (await res.json()) as { traceId: string; accepted?: boolean; steps?: unknown };
  if (started.steps && !started.accepted) {
    return started as CheckoutResponse;
  }
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    const st = await fetch(`${base}/checkouts/${started.traceId}`);
    if (st.ok) {
      const bodyJson = (await st.json()) as CheckoutResponse | null;
      if (bodyJson && bodyJson.in_progress === false) {
        return bodyJson;
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`checkout ${started.traceId} did not finish`);
}

function countSpans(spans: SpanRecord[], service: string): number {
  return spans.filter(
    (s) => s.service === service && /POST/i.test(s.endpoint) && !/checkout/i.test(s.endpoint),
  ).length;
}

function step(result: CheckoutResponse, service: string) {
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

async function seed(baseMain: string): Promise<void> {
  await fetch('http://127.0.0.1:4001/admin/seed', { method: 'POST' });
  await fetch('http://127.0.0.1:2526/admin/reset-greylist', { method: 'POST' });
  await fetch(`${baseMain}/seed`, { method: 'POST' }).catch(() => undefined);
}

async function runScenario(base: string, exp: Expectation): Promise<void> {
  await seed(base);
  const req = scenarioRequest(exp.id);
  console.log(`\n== ${exp.id} ==`);
  const result = await postCheckout(base, req);
  const detail = await fetch(`${base}/traces/${result.traceId}`).then(
    (r) => r.json() as Promise<{ spans: SpanRecord[] }>,
  );
  const spans = detail.spans.length ? detail.spans : result.spans;

  const inv = step(result, 'inventory-service');
  const pay = step(result, 'payment-service');
  const ntf = step(result, 'notification-service');
  const chn = step(result, 'chain-service');

  console.log(
    `  trace ${result.traceId}\n  inventory=${inv?.ok}/${inv?.attempts}/${inv?.finalDecision ?? '-'}` +
      ` payment=${pay?.ok}/${pay?.attempts}/${pay?.finalDecision ?? '-'}` +
      ` notify=${ntf?.ok}/${ntf?.attempts}/${ntf?.finalDecision ?? '-'}` +
      ` chain=${chn?.ok}/${chn?.attempts}/${chn?.finalDecision ?? '-'}`,
  );

  if (exp.chainCalls !== undefined) {
    assert(
      countSpans(spans, 'chain-service') === exp.chainCalls,
      `chain span count ${countSpans(spans, 'chain-service')} === ${exp.chainCalls}`,
    );
  }
  if (exp.paymentCalls !== undefined) {
    assert(
      countSpans(spans, 'payment-service') === exp.paymentCalls,
      `payment span count ${countSpans(spans, 'payment-service')} === ${exp.paymentCalls}`,
    );
  }
  if (exp.notificationCalls !== undefined) {
    assert(
      countSpans(spans, 'notification-service') === exp.notificationCalls,
      `notify span count ${countSpans(spans, 'notification-service')} === ${exp.notificationCalls}`,
    );
  }
  if (exp.inventoryCalls !== undefined) {
    assert(
      countSpans(spans, 'inventory-service') === exp.inventoryCalls,
      `inventory span count ${countSpans(spans, 'inventory-service')} === ${exp.inventoryCalls}`,
    );
  }
  if (exp.chainDecision) {
    assert(chn?.finalDecision === exp.chainDecision, `chain decision ${chn?.finalDecision}`);
  }
  if (exp.paymentDecision) {
    assert(pay?.finalDecision === exp.paymentDecision, `payment decision ${pay?.finalDecision}`);
  }
  if (exp.notificationDecision) {
    assert(
      ntf?.finalDecision === exp.notificationDecision,
      `notify decision ${ntf?.finalDecision}`,
    );
  }
  if (exp.inventoryDecision) {
    assert(inv?.finalDecision === exp.inventoryDecision, `inventory decision ${inv?.finalDecision}`);
  }
  if (exp.notificationOk) assert(ntf?.ok === true, 'notification eventually succeeded');
  if (exp.paymentOk) assert(pay?.ok === true, 'payment eventually succeeded');
  if (exp.chainAttempts) assert(chn?.attempts === exp.chainAttempts, `chain attempts ${chn?.attempts}`);
  if (exp.paymentAttempts) {
    assert(pay?.attempts === exp.paymentAttempts, `payment attempts ${pay?.attempts}`);
  }
  if (exp.notificationAttempts) {
    assert(ntf?.attempts === exp.notificationAttempts, `notify attempts ${ntf?.attempts}`);
  }
  if (exp.inventoryAttempts) {
    assert(inv?.attempts === exp.inventoryAttempts, `inventory attempts ${inv?.attempts}`);
  }

  if (exp.id === 'restricted-rpc') {
    const abort = result.triage_decisions.find((d) => d.action === 'ABORT');
    assert(abort?.attempt_number === 1, 'ABORT logged on attempt_number 1');
  }

  if (exp.id === 'fixable-amount') {
    const retry = result.triage_decisions.find((d) => d.action === 'RETRY_WITH_FIX');
    assert(retry?.action === 'RETRY_WITH_FIX', 'RETRY_WITH_FIX present');
  }
}

async function capIndependence(): Promise<void> {
  for (const cap of ['1', '10']) {
    const port = cap === '1' ? '3010' : '3011';
    console.log(`\n== restricted-rpc ATTEMPT_CAP=${cap} on :${port} ==`);
    const child = startProc(
      `main-cap-${cap}`,
      ['apps/main-service/src/main.ts'],
      { PORT: port, ATTEMPT_CAP: cap, RETRY_DELAY_SECONDS: DELAY },
    );
    try {
      await waitFor(`http://127.0.0.1:${port}/health`);
      await seed(`http://127.0.0.1:${port}`);
      const result = await postCheckout(
        `http://127.0.0.1:${port}`,
        scenarioRequest('restricted-rpc'),
      );
      const detail = await fetch(`http://127.0.0.1:${port}/traces/${result.traceId}`).then(
        (r) => r.json() as Promise<{ spans: SpanRecord[] }>,
      );
      const chainSpans = countSpans(detail.spans, 'chain-service');
      const chn = step(result, 'chain-service');
      const abort = result.triage_decisions.find((d) => d.action === 'ABORT');
      assert(chainSpans === 1, `cap=${cap} chain spans === 1 (got ${chainSpans})`);
      assert(chn?.attempts === 1, `cap=${cap} attempts === 1`);
      assert(abort?.attempt_number === 1, `cap=${cap} triage attempt_number === 1`);
      assert(chn?.finalDecision === 'ABORT', `cap=${cap} ABORT`);
    } finally {
      child.kill('SIGTERM');
    }
  }
}

async function main(): Promise<void> {
  const children: ChildProcess[] = [];
  const startedByUs = await fetch('http://127.0.0.1:3000/health')
    .then(async (r) => {
      if (!r.ok) return true;
      const body = (await r.json()) as { app?: string };
      return body.app !== 'otel-poc';
    })
    .catch(() => true);

  if (startedByUs) {
    children.push(startProc('smtp', ['apps/smtp-sink/src/main.ts']));
    children.push(startProc('rpc', ['apps/chain-rpc-node/src/main.ts']));
    children.push(startProc('inv', ['apps/inventory-service/src/main.ts']));
    children.push(startProc('pay', ['apps/payment-service/src/main.ts']));
    children.push(startProc('ntf', ['apps/notification-service/src/main.ts']));
    children.push(startProc('chn', ['apps/chain-service/src/main.ts']));
    children.push(
      startProc('main', ['apps/main-service/src/main.ts'], {
        RETRY_DELAY_SECONDS: DELAY,
        ATTEMPT_CAP: '3',
      }),
    );
    await waitFor('http://127.0.0.1:2526/health');
    await waitFor('http://127.0.0.1:4104/health');
    await waitFor('http://127.0.0.1:4001/health');
    await waitFor('http://127.0.0.1:4002/health');
    await waitFor('http://127.0.0.1:4003/health');
    await waitFor('http://127.0.0.1:4004/health');
    await waitFor('http://127.0.0.1:3000/health');
  } else {
    console.log('Using already-running services on default ports');
  }

  try {
    for (const exp of EXPECTATIONS) {
      await runScenario('http://127.0.0.1:3000', exp);
    }
    await capIndependence();
  } finally {
    for (const c of children) c.kill('SIGTERM');
  }

  if (failures > 0) {
    console.error(`\n${failures} assertion(s) failed`);
    process.exit(1);
  }
  console.log('\nAll e2e scenarios passed');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
