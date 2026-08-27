import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { bindRequestLogger } from '@klefki-poc/contracts';
import { logStore } from './log-store';
import { mongoModuleOptions } from './mongo';
import { AppController } from './app.controller';
import { IssueService } from './issue.service';
import { TraceStore } from './trace.store';
import { ServiceControlService } from './service-control.service';
import { AiTriageService } from './ai/ai-triage.service';
import { AiEmailService } from './ai/ai-email.service';
import {
  StoredIssue,
  StoredIssueSchema,
  StoredSpan,
  StoredSpanSchema,
  StoredTriage,
  StoredTriageSchema,
} from './schemas';
import { spanExporter } from './tracing';
import { SPAN_EXPORTER } from './tracing/mongo-span.exporter';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env', '../.env'],
    }),
    HttpModule.register({ timeout: 8000, validateStatus: (s) => s >= 200 && s < 300 }),
    MongooseModule.forRootAsync({ useFactory: mongoModuleOptions }),
    MongooseModule.forFeature([
      { name: StoredSpan.name, schema: StoredSpanSchema },
      { name: StoredTriage.name, schema: StoredTriageSchema },
      { name: StoredIssue.name, schema: StoredIssueSchema },
    ]),
  ],
  controllers: [AppController],
  providers: [
    IssueService,
    TraceStore,
    ServiceControlService,
    AiTriageService,
    AiEmailService,
    { provide: SPAN_EXPORTER, useValue: spanExporter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('main-service', logStore)).forRoutes('*');
  }
}
