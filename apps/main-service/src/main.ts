import './tracing';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from '@otel-poc/contracts';
import { AppModule } from './app.module';
import { spanExporter } from './tracing';
import { logStore } from './log-store';

async function bootstrap(): Promise<void> {
  await Promise.all([spanExporter.connect(), logStore.connect()]);
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter('main-service'));
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.enableCors();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`main-service listening on ${port}`);
}

bootstrap().catch((err: unknown) => {
  console.error('main-service failed to start:', err);
  process.exit(1);
});
