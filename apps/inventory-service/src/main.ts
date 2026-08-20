import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from '@otel-poc/contracts';
import { AppModule } from './app.module';
import { logStore } from './log-store';

async function bootstrap(): Promise<void> {
  await logStore.connect();
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter('inventory-service'));
  app.useGlobalPipes(
    new ValidationPipe({ transform: true, whitelist: true }),
  );
  app.enableCors();
  const port = Number(process.env.PORT ?? 4001);
  await app.listen(port);
  console.log(`inventory-service listening on ${port}`);
}

bootstrap().catch((err: unknown) => {
  console.error('inventory-service failed to start:', err);
  process.exit(1);
});
