import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import {
  JSONParseError,
  SignatureValidationFailed,
  messagingApi,
  middleware,
} from '@line/bot-sdk';
import { config, getMissingConfigWarnings } from './config';
import { createWebhookHandler } from './controllers/webhookController';
import { initDatabase } from './db/database';
import { DatabaseRepository } from './db/repositories';
import { LineContentService } from './services/lineContentService';
import { OcrService } from './services/ocrService';
import { ConversationStateMachine } from './services/stateMachine';

export interface CreateAppDeps {
  repo?: DatabaseRepository;
  handleWebhook?: (req: Request, res: Response) => Promise<void> | void;
  channelSecret?: string;
  channelAccessToken?: string;
  geminiApiKey?: string;
}

export function createApp(deps: CreateAppDeps = {}): Express {
  const app = express();

  const channelSecret = deps.channelSecret ?? config.channelSecret;
  const channelAccessToken = deps.channelAccessToken ?? config.channelAccessToken;
  const geminiApiKey = deps.geminiApiKey ?? config.geminiApiKey;

  let cachedDefaultHandler: ((req: Request, res: Response) => Promise<void>) | null = null;
  let activeRepo: DatabaseRepository | undefined = deps.repo;

  const getDefaultWebhookHandler = (): ((req: Request, res: Response) => Promise<void>) => {
    if (!cachedDefaultHandler) {
      activeRepo = activeRepo ?? new DatabaseRepository(initDatabase(config.dbPath));
      const stateMachine = new ConversationStateMachine(activeRepo);
      const lineClient = new messagingApi.MessagingApiClient({
        channelAccessToken,
      });
      const lineContentService = new LineContentService({ channelAccessToken });
      const ocrService = new OcrService({ apiKey: geminiApiKey });

      cachedDefaultHandler = createWebhookHandler({
        repo: activeRepo,
        stateMachine,
        lineClient,
        lineContentService,
        ocrService,
      });
    }
    return cachedDefaultHandler;
  };

  if (!deps.handleWebhook && deps.repo) {
    getDefaultWebhookHandler();
  }

  const resolvedWebhookHandler: RequestHandler = (req, res, next) => {
    const handler = deps.handleWebhook ?? getDefaultWebhookHandler();
    Promise.resolve(handler(req, res)).catch(next);
  };

  // Mount POST /webhook with LINE signature verification middleware BEFORE express.json()
  // because LINE HMAC-SHA256 signature verification requires the raw request body.
  if (channelSecret) {
    const lineMiddleware = middleware({ channelSecret }) as unknown as RequestHandler;
    app.post('/webhook', lineMiddleware, resolvedWebhookHandler);
  } else if (deps.handleWebhook) {
    app.post('/webhook', express.json(), resolvedWebhookHandler);
  } else {
    app.post('/webhook', (_req: Request, res: Response) => {
      res.status(500).json({
        status: 'error',
        message: 'CHANNEL_SECRET is not configured',
      });
    });
  }

  // Global JSON body parser for non-webhook routes
  app.use(express.json());

  app.get('/', (_req: Request, res: Response) => {
    res.status(200).json({
      service: 'line-fuel-tracker',
      status: 'running',
      endpoints: {
        health: 'GET /health',
        webhook: 'POST /webhook',
      },
    });
  });

  app.get('/health', (_req: Request, res: Response) => {
    let dbStatus: 'connected' | 'not_initialized' | 'error' = 'not_initialized';
    if (activeRepo) {
      try {
        dbStatus = activeRepo.ping() ? 'connected' : 'error';
      } catch {
        dbStatus = 'error';
      }
    }

    const healthy = dbStatus !== 'error';
    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      service: 'line-fuel-tracker',
      db: dbStatus,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // Error handler for LINE signature validation and JSON parsing errors
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    if (err instanceof SignatureValidationFailed) {
      res.status(401).json({
        status: 'error',
        message: 'Invalid LINE signature',
      });
      return;
    }

    if (err instanceof JSONParseError) {
      res.status(400).json({
        status: 'error',
        message: 'Invalid JSON payload',
      });
      return;
    }

    console.error('[server] Unhandled error:', err);
    res.status(500).json({
      status: 'error',
      message: 'Internal server error',
    });
  });

  return app;
}

if (require.main === module) {
  for (const warning of getMissingConfigWarnings(config)) {
    console.warn(`[line-fuel-tracker] Warning: ${warning}`);
  }

  const db = initDatabase(config.dbPath);
  const repo = new DatabaseRepository(db);
  const app = createApp({ repo });

  const server = app.listen(config.port, () => {
    console.log(`[line-fuel-tracker] Server listening on port ${config.port}`);
  });

  const shutdown = (signal: NodeJS.Signals) => {
    console.log(`[line-fuel-tracker] Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      try {
        repo.close();
      } catch (err) {
        console.error('[line-fuel-tracker] Error closing database:', err);
      }
      process.exit(0);
    });
    setTimeout(() => {
      try {
        repo.close();
      } catch {
        // ignore
      }
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
