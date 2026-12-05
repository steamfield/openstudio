/**
 * Assembles the API's middleware, resource routes, OpenAPI document and error handlers. The
 * resulting fetch handler runs through the Bun server or directly in HTTP contract tests.
 */

import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import { statusFor } from '@openstudio/library/wire';
import { bodyLimit } from 'hono/body-limit';
import { requestId } from 'hono/request-id';
import { type AssetSource, assetRoutes } from './assets';
import { AppError, envelope, toAppError } from './errors';
import { hostGuard, originGuard, securityHeaders, tokenGuard } from './guards';
import { createLogger, type Logger, requestLogger } from './logging';
import { type McpDeps, mcpRoutes } from './mcp/server';
import { createPresence, type Presence } from './presence';
import type { Site } from './public-url';
import { createRouter } from './router';
import { chartRoutes, type RouteStore } from './routes/charts';
import { type ChartEventSource, type EventOptions, eventRoutes } from './routes/events';
import { healthRoutes } from './routes/health';
import { presenceRoutes } from './routes/presence';
import { signInRoutes } from './sign-in';
import { clientAddress, createTokenLimit } from './token-limit';

/** Dependencies and deployment settings for one server. */
export interface AppOptions {
  mode: 'local';
  folder: string;
  folderLabel?: string;
  token: string;
  requireEditorToken?: boolean;
  version: string;
  assets: AssetSource;
  store: RouteStore & { subscribe?: ChartEventSource['subscribe'] };
  events?: Omit<EventOptions, 'heartbeatMs'>;
  now?: () => number;
  logger?: Logger;
  maxBodyBytes?: number;
  /** Which editor tab has which chart open; one per server. */
  presence?: Presence;
  mcp?: Omit<McpDeps, 'store' | 'logger' | 'token' | 'openChart' | 'requestOpen'>;
  /** Public mode: the one host to answer besides loopback, and the origin for every generated URL. */
  site?: Site;
}

/** Assembles guards and routes with one shared client budget. */
export function createApp(options: AppOptions) {
  const { logger = createLogger('info') } = options;
  const app = createRouter();
  const limit = createTokenLimit(options.now ?? Date.now);
  const presence = options.presence ?? createPresence(options.now ?? Date.now);

  app.use(requestId({ limitLength: 128 }));
  app.use(requestLogger(logger));
  app.use(securityHeaders());
  const warned = new Set<string>();
  app.use(async (c, next) => {
    await next();
    if (c.res.status !== 421 && c.res.status !== 403) return;
    const address = clientAddress(c, options.site);
    if (warned.has(address)) return;
    if (warned.size >= 1024) warned.clear();
    warned.add(address);
    logger.warn({ remoteAddress: address, status: c.res.status }, 'local request refused');
  });
  app.use(hostGuard(options.site));
  const authenticate = tokenGuard(options.token, options.requireEditorToken, options.site, limit);
  if (options.site) app.use(authenticate);
  app.use(originGuard(options.site));
  if (!options.site) app.use(authenticate);
  app.use(
    bodyLimit({
      maxSize: options.maxBodyBytes ?? MAX_PROJECT_BYTES + 65_536,
      onError: () => {
        // parseProject's refusal sentence is not exported by core.
        throw new ImportRefusedError('Choose a Studio project smaller than 20 MB.');
      },
    }),
  );

  app.route('/', healthRoutes(options.version));
  app.route('/_studio/v1', chartRoutes(options.store, { now: options.now ?? Date.now }));
  app.route('/_studio/v1', presenceRoutes(presence));
  const subscribeStore = options.store.subscribe?.bind(options.store);
  if (subscribeStore)
    app.route(
      '/_studio/v1',
      eventRoutes(
        {
          subscribe(listener) {
            const unsubscribeStore = subscribeStore(listener);
            const unsubscribePresence = presence.events(listener);
            return () => {
              unsubscribeStore();
              unsubscribePresence();
            };
          },
        },
        {
          ...options.events,
          heartbeatMs: 20_000,
        },
      ),
    );
  if (options.mcp)
    app.route(
      '/mcp',
      mcpRoutes({
        ...options.mcp,
        origin: options.site?.origin ?? options.mcp.origin,
        openChart: presence.openChart,
        requestOpen: presence.requestOpen,
        store: options.store,
        logger,
        token: options.site || options.requireEditorToken ? options.token : null,
      }),
    );
  const assets = assetRoutes(options.assets, {
    token: options.token,
    folder: options.folderLabel ?? options.folder,
    version: options.version,
  });

  app.doc31('/openapi.json', {
    openapi: '3.1.0',
    info: { title: 'OpenStudio local API', version: options.version },
  });

  if (options.site)
    app.route('/', signInRoutes({ token: options.token, site: options.site, limit }));
  app.route('/', assets);

  // A wrong method on a declared path is a miss too: Hono answers both with the 404 envelope.
  app.notFound((c) => c.json(envelope(new AppError('not_found'), c.get('requestId')), 404));

  app.onError((error, c) => {
    const wire = statusFor(error, {
      conditional:
        c.req.header('If-Match') !== undefined || c.req.header('If-None-Match') !== undefined,
    });
    if (wire) {
      const { status, ...failure } = wire;
      return c.json({ error: { ...failure, requestId: c.get('requestId') } }, status);
    }
    const appError = toAppError(error);
    if (appError.code === 'internal') {
      // Error and cause messages may hold secrets; log only their classes, the cause code and stack frames.
      const cause = error.cause instanceof Error ? error.cause : undefined;
      const causeCode =
        cause && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined;
      logger.error(
        {
          requestId: c.get('requestId'),
          errorClass: error.constructor.name,
          causeClass: cause?.constructor.name,
          causeCode,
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

/** The assembled API router type. */
export type App = ReturnType<typeof createApp>;
