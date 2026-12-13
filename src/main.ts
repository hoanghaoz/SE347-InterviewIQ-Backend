import 'reflect-metadata';
/**
 * This is the main entry point of the application. It sets up the NestJS application, applies global validation pipes, and configures Swagger for API documentation. Finally, it starts the server on the specified port.
 */
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { corsOriginCallback } from './shared/common/cors.config';
import { AllExceptionsFilter } from './shared/common/exceptions.filter';
import { OtelLogger } from './shared/telemetry/otel-logger';

async function bootstrap() {
  // bufferLogs holds startup logs until OtelLogger is attached, so they carry
  // the same format and reach Loki too.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(new OtelLogger());
  app.useGlobalFilters(new AllExceptionsFilter());
  const options = new DocumentBuilder()
    .setTitle('MockMate API')
    .setDescription('API documentation for MockMate application')
    .setVersion('1.0')
    .addTag('auth', 'Authentication related endpoints')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, options);
  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: {
      displayRequestDuration: true,
    },
  });
  app.enableCors({
    origin: corsOriginCallback,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });
  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
