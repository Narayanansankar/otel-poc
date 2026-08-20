import { join } from 'path';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ServeStaticModule } from '@nestjs/serve-static';
import { bindRequestLogger } from '@otel-poc/contracts';
import { logStore } from './log-store';
import { mongoModuleOptions } from './mongo';
import { AppController } from './app.controller';
import { CheckoutService } from './checkout.service';
import { InfraService } from './infra.service';
import { TraceStore } from './trace.store';
import { ServiceControlService } from './service-control.service';
import {
  StoredCheckout,
  StoredCheckoutSchema,
  StoredSpan,
  StoredSpanSchema,
  StoredTriage,
  StoredTriageSchema,
} from './schemas';
import { spanExporter } from './tracing';
import { SPAN_EXPORTER } from './tracing/mongo-span.exporter';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    HttpModule.register({ timeout: 8000 }),
    MongooseModule.forRootAsync({ useFactory: mongoModuleOptions }),
    MongooseModule.forFeature([
      { name: StoredSpan.name, schema: StoredSpanSchema },
      { name: StoredTriage.name, schema: StoredTriageSchema },
      { name: StoredCheckout.name, schema: StoredCheckoutSchema },
    ]),
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', 'public'),
      exclude: [
        '/checkout*',
        '/checkouts*',
        '/traces*',
        '/infra*',
        '/admin*',
        '/health*',
        '/seed*',
        '/logs*',
      ],
    }),
  ],
  controllers: [AppController],
  providers: [
    CheckoutService,
    InfraService,
    TraceStore,
    ServiceControlService,
    { provide: SPAN_EXPORTER, useValue: spanExporter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('main-service', logStore)).forRoutes('*');
  }
}
