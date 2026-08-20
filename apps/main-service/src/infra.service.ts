import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import type { RequestLogEntry } from '@otel-poc/contracts';
import { logStore } from './log-store';
import { TraceStore } from './trace.store';

@Injectable()
export class InfraService {
  constructor(
    @Inject(HttpService) private readonly http: HttpService,
    @Inject(TraceStore) private readonly store: TraceStore,
  ) {}

  async stock() {
    const { data } = await firstValueFrom(
      this.http.get(`${process.env.INVENTORY_URL ?? 'http://127.0.0.1:4001'}/stock`),
    );
    return data;
  }

  async ledger() {
    const { data } = await firstValueFrom(
      this.http.get(`${process.env.PAYMENT_URL ?? 'http://127.0.0.1:4002'}/ledger`),
    );
    return data;
  }

  async inbox() {
    const { data } = await firstValueFrom(
      this.http.get(`${process.env.SMTP_HTTP_URL ?? 'http://127.0.0.1:2526'}/inbox`),
    );
    return data;
  }

  async blocks() {
    const { data } = await firstValueFrom(
      this.http.get(`${process.env.CHAIN_RPC_URL ?? 'http://127.0.0.1:4104'}/chain/blocks`),
    );
    return data;
  }

  async queryLogs(filter: {
    traceId?: string;
    service?: string;
    limit?: number;
  }): Promise<RequestLogEntry[]> {
    return logStore.query({ trace_id: filter.traceId, service: filter.service, limit: filter.limit });
  }

  async seedAll() {
    await firstValueFrom(
      this.http.post(`${process.env.INVENTORY_URL ?? 'http://127.0.0.1:4001'}/admin/seed`),
    );
    await firstValueFrom(
      this.http.post(
        `${process.env.SMTP_HTTP_URL ?? 'http://127.0.0.1:2526'}/admin/reset-greylist`,
      ),
    );
    await this.store.clearTraces();
    return { ok: true };
  }
}
