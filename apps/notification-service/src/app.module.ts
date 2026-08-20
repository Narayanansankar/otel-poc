import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { bindRequestLogger } from '@otel-poc/contracts';
import { logStore } from './log-store';
import { mongoModuleOptions } from './mongo';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { Outbox, OutboxSchema } from './schemas';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({ useFactory: mongoModuleOptions }),
    MongooseModule.forFeature([{ name: Outbox.name, schema: OutboxSchema }]),
  ],
  controllers: [NotificationController],
  providers: [NotificationService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('notification-service', logStore)).forRoutes('*');
  }
}
