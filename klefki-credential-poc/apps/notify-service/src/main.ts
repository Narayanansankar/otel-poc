import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AllExceptionsFilter } from '@klefki-poc/contracts';
import { AppModule } from './app.module';
import { logStore } from './log-store';

async function bootstrap(): Promise<void> {
  await logStore.connect();
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter('notify-service'));
  app.enableCors();
  const port = Number(process.env.PORT ?? 4003);
  await app.listen(port);
  console.log(`notify-service listening on ${port}`);
}

bootstrap().catch((err: unknown) => {
  console.error('notify-service failed to start:', err);
  process.exit(1);
});
