/**
 * Assembles the API's middleware, resource routes, OpenAPI document and error handlers. The
 * resulting fetch handler runs through the Bun server or directly in HTTP contract tests.
 */

import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import { bodyLimit } from 'hono/body-limit';
import { requestId } from 'hono/request-id';
import { assetRoutes } from './assets';
import { AppError, envelope, toAppError } from './errors';
import { hostGuard, originGuard, securityHeaders, tokenGuard } from './guards';
import { createLogger, type Logger, requestLogger } from './logging';
import { createRouter } from './router';
import { healthRoutes } from './routes/health';
import { notesRoutes } from './routes/notes';
import { createMemoryNotes, type NotesStore } from './services/notes';

export interface AppOptions {
  mode: 'local';
  folder: string;
  folderLabel?: string;
  token: string;
  version: string;
  assets: { dir: string } | { devProxy: string };
  now?: () => number;
  logger?: Logger;
  /** Retained stack example dependencies until chart routes replace notes. */
  notes?: NotesStore;
  maxBodyBytes?: number;
}

export function createApp(options: AppOptions) {
  const { logger = createLogger('info'), notes = createMemoryNotes() } = options;
  const app = createRouter();

  app.use(requestId({ limitLength: 128 }));
  app.use(requestLogger(logger));
  app.use(securityHeaders());
  const warned = new Set<string>();
  app.use(async (c, next) => {
    await next();
    if (c.res.status !== 421 && c.res.status !== 403) return;
    const address = c.env?.remoteAddress ?? 'in-process';
    if (warned.has(address)) return;
    if (warned.size >= 1024) warned.clear();
    warned.add(address);
    logger.warn({ remoteAddress: address, status: c.res.status }, 'local request refused');
  });
  app.use(hostGuard());
  app.use(originGuard());
  app.use(tokenGuard(options.token));
  app.use(
    bodyLimit({
      maxSize: options.maxBodyBytes ?? MAX_PROJECT_BYTES + 65_536,
      onError: () => {
        throw new AppError('payload_too_large');
      },
    }),
  );

  app.route('/', healthRoutes(options.version));
  const assets = assetRoutes(options.assets, {
    token: options.token,
    folder: options.folderLabel ?? options.folder,
    version: options.version,
  });
  app.route('/', notesRoutes(notes));

  app.doc31('/openapi.json', {
    openapi: '3.1.0',
    info: { title: 'API', version: '1' },
  });

  app.route('/', assets);

  // A wrong method on a declared path is a miss too: Hono answers both with the 404 envelope.
  app.notFound((c) => c.json(envelope(new AppError('not_found'), c.get('requestId')), 404));

  app.onError((error, c) => {
    const appError = toAppError(error);
    if (appError.code === 'internal') {
      // The class and stack go to the log; the message may hold secrets, so it stays out.
      logger.error(
        {
          requestId: c.get('requestId'),
          errorClass: error.constructor.name,
          stack: error.stack
            ?.split('\n')
            .filter((line) => /^\s+at\s/.test(line))
            .join('\n'),
        },
        'unhandled error',
      );
    }
    return c.json(envelope(appError, c.get('requestId')), appError.status);
  });

  return app;
}

export type App = ReturnType<typeof createApp>;
