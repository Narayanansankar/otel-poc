import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { bindRequestLogger } from '@klefki-poc/contracts';
import { logStore } from './log-store';
import { MonarchaController } from './monarcha.controller';
import { MonarchaService } from './monarcha.service';

@Module({
  controllers: [MonarchaController],
  providers: [MonarchaService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('monarcha-service', logStore)).forRoutes('*');
  }
}
