import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { bindRequestLogger } from '@otel-poc/contracts';
import { logStore } from './log-store';
import { mongoModuleOptions } from './mongo';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { LedgerEntry, LedgerEntrySchema } from './schemas';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({ useFactory: mongoModuleOptions }),
    MongooseModule.forFeature([{ name: LedgerEntry.name, schema: LedgerEntrySchema }]),
  ],
  controllers: [PaymentController],
  providers: [PaymentService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('payment-service', logStore)).forRoutes('*');
  }
}
