import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AllExceptionsFilter } from '@klefki-poc/contracts';
import { AppModule } from './app.module';
import { logStore } from './log-store';

async function bootstrap(): Promise<void> {
  await logStore.connect();
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter('monarcha-service'));
  app.enableCors();
  const port = Number(process.env.PORT ?? 4002);
  await app.listen(port);
  console.log(`monarcha-service listening on ${port}`);
}

bootstrap().catch((err: unknown) => {
  console.error('monarcha-service failed to start:', err);
  process.exit(1);
});
