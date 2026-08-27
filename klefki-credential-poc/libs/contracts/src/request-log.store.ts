import { MongoClient, type Collection, type Db } from 'mongodb';

export interface RequestLogEntry {
  service: string;
  method: string;
  path: string;
  status: number;
  duration_ms: number;
  trace_id?: string;
  traceparent?: string;
  timestamp: string;
}

/**
 * Lightweight MongoDB writer for per-request logs. Same pattern as the checkout
 * otel-poc: raw driver, collection logs.requests, indexed by trace_id.
 */
export class RequestLogStore {
  private client: MongoClient;
  private db?: Db;
  private collection?: Collection<RequestLogEntry>;

  constructor(
    private readonly mongoUrl = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017',
    private readonly dbName = process.env.MONGO_DB ?? 'klefki_otel_poc',
  ) {
    this.client = new MongoClient(this.mongoUrl, { serverSelectionTimeoutMS: 4000 });
  }

  async connect(): Promise<void> {
    try {
      await this.client.connect();
      this.db = this.client.db(this.dbName);
      this.collection = this.db.collection<RequestLogEntry>('logs.requests');
      await this.collection.createIndex({ trace_id: 1 });
      await this.collection.createIndex({ timestamp: -1 });
      await this.collection.createIndex({ service: 1, timestamp: -1 });
    } catch (err) {
      console.warn(
        `Mongo unavailable at ${this.mongoUrl} — request logs disabled. Start mongod or: docker compose up -d mongo`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  async write(entry: RequestLogEntry): Promise<void> {
    if (!this.collection) return;
    await this.collection.insertOne({ ...entry });
  }

  async query(filter: {
    trace_id?: string;
    service?: string;
    limit?: number;
  }): Promise<RequestLogEntry[]> {
    if (!this.collection) return [];
    const q: Record<string, unknown> = {};
    if (filter.trace_id) q.trace_id = filter.trace_id;
    if (filter.service) q.service = filter.service;
    return this.collection
      .find(q)
      .sort({ timestamp: -1 })
      .limit(filter.limit ?? 200)
      .toArray()
      .then((docs) =>
        docs.map(({ _id: _unused, ...rest }) => rest as RequestLogEntry),
      );
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}
