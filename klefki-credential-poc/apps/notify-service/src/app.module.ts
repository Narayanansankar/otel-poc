import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { bindRequestLogger } from '@klefki-poc/contracts';
import { logStore } from './log-store';
import { NotifyController } from './notify.controller';
import { NotifyService } from './notify.service';

@Module({
  controllers: [NotifyController],
  providers: [NotifyService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('notify-service', logStore)).forRoutes('*');
  }
}
