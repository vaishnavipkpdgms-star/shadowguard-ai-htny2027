import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_STATUSES,
  validateEscalationMetadata,
  validateEscalationPatch,
} from './src/engine/escalationSchema';
import {
  getPublicGuidanceTopics,
  validateGuidanceSearchRequest,
} from './src/engine/guidanceSchema';
import { EscalationStatus } from './src/engine/types';
import { EscalationStore } from './server/escalationStore';
import {
  buildAllowedOrigins,
  isOriginAllowed,
  normalizeExtensionId,
} from './server/originPolicy';
import {
  FetchLike,
  isTavilyConfigured,
  searchTavilyGuidance,
} from './server/tavilyClient';

/**
 * Localhost-only Express backend for AegisMask Phase 4.
 *
 * Mandatory security posture:
 * - Binds strictly to 127.0.0.1 (never 0.0.0.0).
 * - Validates Origin against an exact allowlist (local dashboard + single configured AEGIS_EXTENSION_ID).
 * - Rejects wildcard origins (`*` or `chrome-extension://*`).
 * - Enforces metadata-only exact-key allowlist and rejects raw prompts/secrets without echoing bodies.
 */

export interface CreateAppOptions {
  port?: number;
  extensionId?: string;
  store?: EscalationStore;
  tavilyApiKey?: string;
  tavilyFetch?: FetchLike;
}

export function createApiApp(options: CreateAppOptions = {}) {
  const port = options.port ?? Number(process.env.PORT ?? 3000);
  const configuredExtId = options.extensionId ?? process.env.AEGIS_EXTENSION_ID;
  const normalizedExtId = normalizeExtensionId(configuredExtId);
  const allowedOrigins = buildAllowedOrigins({
    port,
    extensionId: configuredExtId,
  });
  const store = options.store ?? new EscalationStore();

  const app = express();
  app.disable('x-powered-by');

  // Strict security headers for local API responses
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    next();
  });

  // Strict Origin / CORS enforcement (never emits wildcard origins)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    const isMutating =
      req.method === 'POST' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE' ||
      req.method === 'PUT';

    if (req.method === 'OPTIONS') {
      if (!isOriginAllowed(origin, allowedOrigins)) {
        res.status(403).json({
          ok: false,
          error: 'Origin is not permitted by AegisMask local policy.',
        });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin as string);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.status(204).end();
      return;
    }

    if (origin !== undefined) {
      if (!isOriginAllowed(origin, allowedOrigins)) {
        res.status(403).json({
          ok: false,
          error: 'Origin is not permitted by AegisMask local policy.',
        });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else if (isMutating) {
      // Mutating calls must carry an allowlisted Origin header (dashboard or configured extension)
      res.status(403).json({
        ok: false,
        error: 'Missing allowed Origin header.',
      });
      return;
    }

    next();
  });

  // Enforce JSON Content-Type on POST / PATCH before body parsing
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'POST' || req.method === 'PATCH') {
      const contentType = req.headers['content-type'] ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        res.status(415).json({
          ok: false,
          error: 'Content-Type must be application/json.',
        });
        return;
      }
    }
    next();
  });

  // Small strict body limit to prevent oversized prompt dumps
  app.use('/api', express.json({ limit: '8kb', strict: true }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'aegismask-local-backend',
      mode: 'metadata-only',
      bindHost: '127.0.0.1',
      extensionOriginConfigured: Boolean(normalizedExtId),
    });
  });

  app.get('/api/escalations', (req: Request, res: Response) => {
    const rawStatus = req.query.status;
    let statusFilter: EscalationStatus | undefined;

    if (rawStatus !== undefined) {
      if (typeof rawStatus !== 'string' || !ALLOWED_STATUSES.has(rawStatus as EscalationStatus)) {
        res.status(400).json({
          ok: false,
          error: 'status filter must be pending, reviewing, or resolved.',
        });
        return;
      }
      statusFilter = rawStatus as EscalationStatus;
    }

    res.json({
      ok: true,
      events: store.list(statusFilter),
      summary: store.getSummary(),
    });
  });

  app.post('/api/escalations', (req: Request, res: Response) => {
    const validation = validateEscalationMetadata(req.body);
    if (!validation.ok) {
      // Never log or echo req.body values in error responses
      res.status(400).json({
        ok: false,
        error: validation.error,
        fields: validation.fields,
      });
      return;
    }

    const { duplicate, event } = store.ingest(validation.value);
    res.status(duplicate ? 200 : 201).json({
      ok: true,
      duplicate,
      event,
      summary: store.getSummary(),
    });
  });

  app.patch('/api/escalations/:eventId', (req: Request, res: Response) => {
    const eventId = req.params.eventId;
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(eventId)) {
      res.status(400).json({
        ok: false,
        error: 'Invalid eventId format.',
      });
      return;
    }

    const validation = validateEscalationPatch(req.body);
    if (!validation.ok) {
      res.status(400).json({
        ok: false,
        error: validation.error,
        fields: validation.fields,
      });
      return;
    }

    const updated = store.update(eventId, validation.value);
    if (!updated) {
      res.status(404).json({
        ok: false,
        error: 'Escalation event not found.',
      });
      return;
    }

    res.json({
      ok: true,
      event: updated,
      summary: store.getSummary(),
    });
  });

  app.delete('/api/escalations', (_req: Request, res: Response) => {
    const cleared = store.clearAll();
    res.json({
      ok: true,
      cleared,
      summary: store.getSummary(),
    });
  });

  // Block extension origins from accessing Tavily guidance routes (dashboard-only)
  app.use('/api/guidance', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && origin.startsWith('chrome-extension://')) {
      res.status(403).json({
        ok: false,
        error: 'Guidance search is available to the local governance dashboard only.',
      });
      return;
    }
    next();
  });

  app.get('/api/guidance/topics', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: isTavilyConfigured(options.tavilyApiKey),
      topics: getPublicGuidanceTopics(),
    });
  });

  app.post('/api/guidance/search', async (req: Request, res: Response) => {
    const validation = validateGuidanceSearchRequest(req.body);
    if (!validation.ok) {
      res.status(400).json({
        ok: false,
        error: validation.error,
        fields: validation.fields,
      });
      return;
    }

    const searchResult = await searchTavilyGuidance({
      query: validation.value.finalQuery,
      apiKey: options.tavilyApiKey,
      fetchImpl: options.tavilyFetch,
    });

    if (!searchResult.ok) {
      res.status(searchResult.statusCode).json({
        ok: false,
        code: searchResult.code,
        error: searchResult.error,
      });
      return;
    }

    res.json({
      ok: true,
      source: searchResult.source,
      queriedAt: searchResult.queriedAt,
      topic: {
        id: validation.value.topic.id,
        label: validation.value.topic.label,
        category: validation.value.topic.category,
      },
      query: validation.value.finalQuery,
      results: searchResult.results,
    });
  });

  // Safe error handler (never logs or echoes request body / secrets)
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 400;

    if (status === 413) {
      res.status(413).json({
        ok: false,
        error: 'Payload exceeds 8kb metadata-only limit.',
      });
      return;
    }

    res.status(400).json({
      ok: false,
      error: 'Invalid JSON request.',
    });
  });

  return { app, store, allowedOrigins, normalizedExtId };
}

async function startServer() {
  const PORT = Number(process.env.PORT ?? 3000);
  const HOST = '127.0.0.1'; // Strictly localhost-only per Phase 4 security mandate
  const { app, normalizedExtId } = createApiApp({ port: PORT });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(
      `AegisMask local server listening on http://${HOST}:${PORT} (metadata-only mode)`
    );
    if (!normalizedExtId) {
      console.log(
        'AEGIS_EXTENSION_ID is not set — only local dashboard origins are allowed until your unpacked extension ID is configured.'
      );
    }
  });
}

// Run only when executed directly as the server entry point
const isDirectRun =
  typeof process.argv[1] === 'string' &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectRun) {
  void startServer();
}
