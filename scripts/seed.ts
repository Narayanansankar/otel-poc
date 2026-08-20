import { MongoClient } from 'mongodb';

const uri = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017';
const dbName = process.env.MONGO_DB ?? 'otel_poc';

async function main(): Promise<void> {
  const inventoryUrl = process.env.INVENTORY_URL ?? 'http://127.0.0.1:4001';
  const smtpHttp = process.env.SMTP_HTTP_URL ?? 'http://127.0.0.1:2526';

  const inv = await fetch(`${inventoryUrl}/admin/seed`, { method: 'POST' });
  if (!inv.ok) {
    throw new Error(`inventory seed failed: ${inv.status} ${await inv.text()}`);
  }
  await fetch(`${smtpHttp}/admin/reset-greylist`, { method: 'POST' }).catch(() => undefined);

  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  await db.collection('traces.spans').deleteMany({});
  await db.collection('traces.triage_log').deleteMany({});
  await db.collection('traces.checkouts').deleteMany({});
  await client.close();
  console.log(`Seeded inventory and cleared traces in ${dbName}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
