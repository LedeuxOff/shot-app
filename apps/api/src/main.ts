import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { env } from './config/env';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.enableCors({
    origin: env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    credentials: true,
  });
  app.enableShutdownHooks();

  // OpenAPI → из него генерируются клиенты для веба, iOS и Android
  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('Shot API').setVersion('1').addBearerAuth().build(),
  );
  SwaggerModule.setup('api/docs', app, doc);

  await app.listen(env.API_PORT);
  console.log(`API: http://localhost:${env.API_PORT}/api/v1 · docs: /api/docs`);
}

void bootstrap();
