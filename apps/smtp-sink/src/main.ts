import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from '@otel-poc/contracts';
import { AppModule } from './app.module';
import { logStore } from './log-store';

async function bootstrap(): Promise<void> {
  await logStore.connect();
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter('smtp-sink'));
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.enableCors();
  const port = Number(process.env.HTTP_PORT ?? 2526);
  await app.listen(port);
  console.log(`smtp-sink HTTP on ${port}; SMTP on ${process.env.SMTP_PORT ?? 2525}`);
}

bootstrap().catch((err: unknown) => {
  console.error('smtp-sink failed to start:', err);
  process.exit(1);
});
