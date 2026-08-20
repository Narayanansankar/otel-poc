# OpenTelemetry multi-service checkout POC

A local proof-of-concept: one checkout request, four real downstream NestJS services, client-side OpenTelemetry in `main-service` only, a content-based (non-AI) triage classifier, a retry loop that *acts* on those decisions, and a live dashboard.

No cloud accounts, no API keys, no external network.

## Prerequisites

- Node.js 20+
- npm 9+
If Docker is not installed, a local `mongod` on port 27017 is enough:

```bash
mkdir -p .data/mongo
mongod --dbpath .data/mongo --bind_ip 127.0.0.1 --port 27017
```

## Ports

| Process | Port | Role |
|---|---|---|
| main-service | 3000 | Checkout API, trace store, triage, production UI |
| inventory-service | 4001 | Real stock decrement in MongoDB |
| payment-service | 4002 | Payment ledger + Luhn checksum; known decline PAN |
| notification-service | 4003 | nodemailer → local SMTP |
| chain-service | 4004 | JSON-RPC client of the local node |
| chain-rpc-node | 4104 | JSON-RPC 2.0 stub |
| smtp-sink SMTP | 2525 | Real SMTP with greylisting |
| smtp-sink HTTP | 2526 | Captured inbox API |
| web (Vite, optional) | 5173 | Dashboard dev server |

## One-command start

```bash
npm install
docker compose up -d mongo   # skip if mongod is already running
npm start
```

Each service is still independently runnable, e.g. `npm run start:inventory`.

Re-seed inventory and clear traces:

```bash
npm run seed
```

## Dashboard

- **Dev:** `npm run start:web` then open http://localhost:5173 (proxies API to :3000). Services must already be running.
- **Prod build:** `npm run build` then `npm start`. The UI is served by main-service at http://localhost:3000/

The main flow is a **shop**: pick Classic Tee / Hoodie / Mug, place an order. On the right, **Stop / Start** a microservice while the order is in flight (there is a short pause before each step). A downed service produces `ECONNREFUSED` → triage **retries**; if it is still down after 3 attempts it **escalates to a human**. Restart **both** `npm start` and `npm run start:web` after pulling these UI changes.


## Tests

```bash
# Pure triage() unit tests — no Nest, no DB, no HTTP
npm test

# Requirement 9 scenarios against real services (starts them if needed)
# Uses RETRY_DELAY_SECONDS=1
npm run test:e2e
```

The e2e suite asserts **HTTP call counts from stored spans**, not just the final JSON. It also respawns main-service with `ATTEMPT_CAP=1` and `ATTEMPT_CAP=10` to prove the restricted-RPC abort is independent of the cap.

## Scenarios (real input, no fail flags)

| Scenario | Input that causes it | Expected |
|---|---|---|
| Restricted RPC | `walletAddress: restricted-rpc-wallet` | `ABORT` on attempt 1, exactly 1 call |
| Transient congestion | `walletAddress: congested-rpc-wallet` | `RETRY_AS_IS` then escalate at cap (3 calls) |
| Greylisted mail | `recipient: always-fail@test.local` | SMTP 450 once, success on attempt 2 |
| Fixable amount | `amount: -25` | `RETRY_WITH_FIX`, success on attempt 2; only `amount` changes |
| Card decline | Luhn-valid `4000000000000002` | `ESCALATE_TO_HUMAN`, 1 call |
| Stock shortage | `sku: sku-limited-hoodie` | `ESCALATE_TO_HUMAN`, 1 call |
| Attempt cap | `recipient: permanently-fails@test.local` | retry then escalate at exactly 3 |

Defaults: `ATTEMPT_CAP=3`, `RETRY_DELAY_SECONDS=5` (override via env). The SMS notify channel is the only probabilistic path (~1 in 3 carrier failures).

## Verify real infrastructure (`mongosh`)

```bash
mongosh otel_poc
```

```js
db.getCollection('inventory.stock').find()
db.getCollection('inventory.reservations').find().limit(5)
db.getCollection('payments.ledger').find().sort({ created_at: -1 }).limit(5)
db.getCollection('notifications.outbox').find().limit(5)
db.getCollection('notifications.inbox').find().limit(5)
db.getCollection('chain.blocks').find().sort({ number: -1 }).limit(5)
db.getCollection('chain.receipts').find().limit(5)
db.getCollection('traces.spans').find().sort({ timestamp: -1 }).limit(10)
db.getCollection('traces.triage_log').find().sort({ timestamp: -1 }).limit(10)
db.getCollection('traces.checkouts').find().sort({ created_at: -1 }).limit(5)
```

SMTP inbox (HTTP): `curl http://127.0.0.1:2526/inbox`

Minted blocks: `curl http://127.0.0.1:4104/chain/blocks`

## Layout

```
apps/main-service          checkout + OTel + triage + UI (3000)
apps/inventory-service     MongoDB stock (4001)
apps/payment-service       MongoDB ledger (4002)
apps/notification-service  nodemailer (4003)
apps/chain-service         JSON-RPC client (4004)
apps/chain-rpc-node        JSON-RPC 2.0 node (4104)
apps/smtp-sink             SMTP 2525 + inbox HTTP 2526
apps/web                   React + Vite dashboard
libs/contracts             shared types + pure triage()
```

OpenTelemetry is installed **only** in `main-service`. `src/tracing.ts` is imported as the first line of `main.ts` so HTTP auto-instrumentation wraps outbound calls. Downstream services are unaware of tracing.

The classifier is `libs/contracts/src/triage.ts` — a pure function with no Nest container. It pattern-matches the **real error text** (and status code). Restricted/forbidden content is checked *before* the attempt cap so an RPC access denial stops on attempt 1.
