import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { bindRequestLogger } from '@klefki-poc/contracts';
import { logStore } from './log-store';
import { TemplateController } from './template.controller';
import { TemplateService } from './template.service';

@Module({
  controllers: [TemplateController],
  providers: [TemplateService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(bindRequestLogger('template-service', logStore)).forRoutes('*');
  }
}
