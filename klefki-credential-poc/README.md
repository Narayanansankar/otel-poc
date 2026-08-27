# Klefki credential-issue OpenTelemetry POC

Local proof-of-concept: one `POST /credential/issue`, four real NestJS services, client-side OpenTelemetry in `main-service` only, a content-based (non-AI) triage classifier, a retry loop that *acts* on those decisions, and MongoDB storage for spans, triage, and request logs.

No cloud accounts, no API keys, no order-processing domain.

## Domain mapping (comments in code, not Klefki production modules)

| Klefki | This POC |
|---|---|
| `POST /credential/issue` | `main-service` `POST /credential/issue` |
| `KlefkiMonarchaClientService.createCredential` | `monarcha-service` `POST /credential/create` |
| wallet `createIdentity` / `registerDID` + chain mint | `onchain-service` `POST /wallet/mint` |
| credential template validity | `template-service` `POST /resolve` |
| `sendEmail` / `sendPn` | `notify-service` `POST /notify` |

`orderId` on the issue body is a **correlation id** (credential/issue id), not a commerce order.

## Prerequisites

- Node.js 16.20.2+ (20+ preferred)
- npm 8+
- MongoDB on `127.0.0.1:27017` (Docker below, or local `mongod`)

```bash
docker compose up -d mongo
```

If the sibling checkout POC is already using ports 3000 / 4001–4004, stop it first.

## One-command start

```bash
npm install
docker compose up -d mongo   # skip if mongod is already running
npm start
```

Issue API: http://localhost:3000/credential/issue

Mongo database: `klefki_otel_poc`

| Process | Port |
|---|---|
| main-service | 3000 |
| template-service | 4001 |
| monarcha-service | 4002 |
| notify-service | 4003 |
| onchain-service | 4004 |

## Happy-path request

```json
{
  "sku": "unused",
  "credentialTemplateId": "tmpl-classic-diploma",
  "quantity": 1,
  "amount": 25.00,
  "holderEmail": "customer@example.com",
  "notifyChannel": "email",
  "recipient": "customer@example.com",
  "orderId": "ord_123",
  "walletAddress": "0x000000000000000000000000000000000000dEaD",
  "mintVc": false
}
```

`sku` / `quantity` are ignored. `amount` is only used by Monarcha as an issuance-fee check (negative amount → 400 `INVALID_AMOUNT` → `RETRY_WITH_FIX`).

Look up one trace: `GET http://localhost:3000/traces/:traceId`  
Request logs: `GET http://localhost:3000/logs?traceId=...`

## Tests

```bash
npm test          # triage() unit tests
npm run test:e2e  # Requirement 9 scenarios (starts services if needed)
```

## Mongo collections

```js
// mongosh klefki_otel_poc
db.getCollection('traces.spans').find().sort({ timestamp: -1 }).limit(10)
db.getCollection('traces.triage_log').find().sort({ timestamp: -1 }).limit(10)
db.getCollection('traces.issues').find().sort({ created_at: -1 }).limit(5)
db.getCollection('logs.requests').find().sort({ timestamp: -1 }).limit(20)
```

## Layout

```
klefki-credential-poc/
  apps/main-service       issue API + OTel + triage (3000)
  apps/template-service   in-memory templates (4001)
  apps/monarcha-service   credential create (4002)
  apps/notify-service     email/PN delivery (4003)
  apps/onchain-service    wallet / chain RPC (4004)
  libs/contracts          shared types + pure triage()
```

OpenTelemetry is installed **only** in `main-service`. Downstream services are unaware of tracing.

The classifier is `libs/contracts/src/triage.ts` — a pure function. Restricted/forbidden content is checked *before* the attempt cap so an RPC access denial stops on attempt 1.
