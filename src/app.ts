import express from 'express';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import type { AppConfig } from './config/env.js';
import { loadEnv } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { frontendAssets } from './middleware/frontendAssets.js';
import { letraRoutes } from './routes/letraRoutes.js';
import { ordenCompraRoutes } from './routes/ordenCompraRoutes.js';
import { ordenVentaRoutes } from './routes/ordenVentaRoutes.js';

export function createApp(options?: {
  config?: AppConfig;
}) {
  const config = options?.config ?? loadEnv();
  const logger = pino({
    level: config.nodeEnv === 'test' ? 'silent' : 'info'
  });
  const app = express();

  app.disable('x-powered-by');
  app.locals.config = config;
  app.use(express.json({ limit: '1mb' }));
  app.use(
    pinoHttp({
      logger
    })
  );

  // Health check route
  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use(letraRoutes(config));
  app.use(ordenCompraRoutes(config));
  app.use(ordenVentaRoutes(config));

  if (config.serveFrontend) {
    app.use(frontendAssets(config));
  }

  app.use(errorHandler);

  return app;
}
