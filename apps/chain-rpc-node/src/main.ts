import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from '@otel-poc/contracts';
import { AppModule } from './app.module';
import { logStore } from './log-store';

async function bootstrap(): Promise<void> {
  await logStore.connect();
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter('chain-rpc-node'));
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.enableCors();
  const port = Number(process.env.PORT ?? 4104);
  await app.listen(port);
  console.log(`chain-rpc-node listening on ${port}`);
}

bootstrap().catch((err: unknown) => {
  console.error('chain-rpc-node failed to start:', err);
  process.exit(1);
});
