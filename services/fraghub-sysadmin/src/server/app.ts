import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { join } from 'path';
import { existsSync } from 'fs';

import { lanOnly } from './middleware/lanOnly.js';
import { requireToken } from './middleware/auth.js';
import servicesRouter from './routes/services.js';
import logsRouter from './routes/logs.js';
import databaseRouter from './routes/database.js';
import updatesRouter from './routes/updates.js';
import systemRouter from './routes/system.js';

export interface AppConfig {
  token: string;
  /** Express `trust proxy` value. Only set it when a reverse proxy really sits in front (e.g. 'loopback'). */
  trustProxy?: string;
  publicDir?: string;
}

export function createApp({ token, trustProxy, publicDir }: AppConfig): express.Express {
  const app = express();

  // Without an explicit proxy, X-Forwarded-For is ignored and req.ip is the socket address.
  app.set('trust proxy', trustProxy ? trustProxy : false);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: false }));
  app.use(express.json());

  app.use(lanOnly);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(requireToken(token));

  app.use('/api/services', servicesRouter);
  app.use('/api/logs', logsRouter);
  app.use('/api/db', databaseRouter);
  app.use('/api/updates', updatesRouter);
  app.use('/api/system', systemRouter);

  if (publicDir && existsSync(publicDir)) {
    app.use(express.static(publicDir));
    app.get('*', (_req, res) => {
      res.sendFile(join(publicDir, 'index.html'));
    });
  }

  return app;
}
