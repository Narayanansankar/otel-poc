import { Body, Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { CheckoutRequestDto } from '@otel-poc/contracts';
import { CheckoutService } from './checkout.service';
import { TraceStore } from './trace.store';
import { InfraService } from './infra.service';
import {
  ServiceControlService,
  type ManagedServiceName,
} from './service-control.service';

@Controller()
export class AppController {
  constructor(
    @Inject(CheckoutService) private readonly checkout: CheckoutService,
    @Inject(TraceStore) private readonly store: TraceStore,
    @Inject(InfraService) private readonly infra: InfraService,
    @Inject(ServiceControlService) private readonly services: ServiceControlService,
  ) {}

  @Get('health')
  health(): { ok: true; app: 'otel-poc' } {
    return { ok: true, app: 'otel-poc' };
  }

  @Post('checkout')
  checkoutOrder(@Body() body: CheckoutRequestDto) {
    return this.checkout.startCheckout(body);
  }

  @Get('checkouts/:traceId')
  async checkoutStatus(@Param('traceId') traceId: string) {
    return this.checkout.getCheckout(traceId);
  }

  @Post('checkouts/:traceId/resume')
  resumeCheckout(@Param('traceId') traceId: string) {
    return this.checkout.resumeCheckout(traceId);
  }

  @Get('traces')
  traces() {
    return this.store.listRecent();
  }

  @Get('traces/:traceId')
  trace(@Param('traceId') traceId: string) {
    return this.store.getTrace(traceId);
  }

  @Get('infra/stock')
  stock() {
    return this.infra.stock();
  }

  @Get('infra/ledger')
  ledger() {
    return this.infra.ledger();
  }

  @Get('infra/inbox')
  inbox() {
    return this.infra.inbox();
  }

  @Get('infra/blocks')
  blocks() {
    return this.infra.blocks();
  }

  @Get('admin/services')
  serviceStatus() {
    return this.services.status();
  }

  @Post('admin/services/:name/stop')
  stopService(@Param('name') name: string) {
    return this.services.stop(name as ManagedServiceName);
  }

  @Post('admin/services/:name/start')
  startService(@Param('name') name: string) {
    return this.services.start(name as ManagedServiceName);
  }

  @Get('logs')
  logs(
    @Query('traceId') traceId?: string,
    @Query('service') service?: string,
    @Query('limit') limit?: string,
  ) {
    return this.infra.queryLogs({ traceId, service, limit: limit ? Number(limit) : undefined });
  }

  @Post('seed')
  seed() {
    return this.infra.seedAll();
  }
}
