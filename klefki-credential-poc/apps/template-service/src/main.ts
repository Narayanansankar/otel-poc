import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AllExceptionsFilter } from '@klefki-poc/contracts';
import { AppModule } from './app.module';
import { logStore } from './log-store';

async function bootstrap(): Promise<void> {
  await logStore.connect();
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter('template-service'));
  app.enableCors();
  const port = Number(process.env.PORT ?? 4001);
  await app.listen(port);
  console.log(`template-service listening on ${port}`);
}

bootstrap().catch((err: unknown) => {
  console.error('template-service failed to start:', err);
  process.exit(1);
});
