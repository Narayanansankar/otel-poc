import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { bindRequestLogger } from '@otel-poc/contracts';
import { logStore } from './log-store';
import { mongoModuleOptions } from './mongo';
import { SmtpController } from './smtp.controller';
import { SmtpSinkService } from './smtp.service';
import { InboxMessage, InboxMessageSchema } from './schemas';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({ useFactory: mongoModuleOptions }),
    MongooseModule.forFeature([
      { name: InboxMessage.name, schema: InboxMessageSchema },
    ]),
  ],
  controllers: [SmtpController],
  providers: [SmtpSinkService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('smtp-sink', logStore)).forRoutes('*');
  }
}
