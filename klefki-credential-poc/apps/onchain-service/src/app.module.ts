import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { bindRequestLogger } from '@klefki-poc/contracts';
import { logStore } from './log-store';
import { OnchainController } from './onchain.controller';
import { OnchainService } from './onchain.service';

@Module({
  controllers: [OnchainController],
  providers: [OnchainService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('onchain-service', logStore)).forRoutes('*');
  }
}
