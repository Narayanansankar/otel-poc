import './tracing';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AllExceptionsFilter } from '@klefki-poc/contracts';
import { AppModule } from './app.module';
import { spanExporter } from './tracing';
import { logStore } from './log-store';

async function connectStores(): Promise<void> {
  try {
    await Promise.race([
      Promise.all([spanExporter.connect(), logStore.connect()]),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Mongo connect timed out after 8s')), 8000),
      ),
    ]);
    console.log('main-service: Mongo connected');
  } catch (err) {
    console.error(
      'main-service: Mongo unavailable — API will still listen. Start Docker mongo or mongod.',
      err,
    );
  }
}

async function bootstrap(): Promise<void> {
  console.log('main-service: bootstrap starting');
  await connectStores();
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new AllExceptionsFilter('main-service'));
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.enableCors();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '127.0.0.1');
  console.log(`main-service listening on ${port}`);
}

bootstrap().catch((err: unknown) => {
  console.error('main-service failed to start:', err);
  process.exit(1);
});
