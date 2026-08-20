import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { bindRequestLogger } from '@otel-poc/contracts';
import { logStore } from './log-store';
import { mongoModuleOptions } from './mongo';
import { ChainController } from './chain.controller';
import { ChainService } from './chain.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({ useFactory: mongoModuleOptions }),
    HttpModule.register({ timeout: 600 }),
  ],
  controllers: [ChainController],
  providers: [ChainService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('chain-service', logStore)).forRoutes('*');
  }
}
