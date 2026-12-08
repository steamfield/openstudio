/**
 * Assembles the API's middleware, resource routes, OpenAPI document and error handlers. The
 * resulting fetch handler runs through the Bun server or directly in HTTP contract tests.
 */

import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import { statusFor } from '@openstudio/library/wire';
import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requestId } from 'hono/request-id';
import type { AccountsDeps } from './accounts/deps';
import { accountFailure } from './accounts/http-errors';
import { type AssetSource, assetRoutes } from './assets';
import { AppError, envelope, toAppError } from './errors';
import { hostGuard, limitGuard, originGuard, securityHeaders, tokenGuard } from './guards';
import { createLogger, type Logger, requestLogger } from './logging';
import { type McpDeps, mcpRoutes } from './mcp/server';
import { createPresence, type Presence } from './presence';
import type { Site } from './public-url';
import { type AppEnv, createRouter } from './router';
import { chartRoutes, type RouteStore } from './routes/charts';
import { type ChartEventSource, type EventOptions, eventRoutes } from './routes/events';
import { healthRoutes } from './routes/health';
import { presenceRoutes } from './routes/presence';
import { signInGuard, signInRoutes } from './sign-in';
import { matchesToken } from './token';
import { clientAddress, createTokenLimit, type TokenLimit } from './token-limit';

/** Dependencies and deployment settings for one server. */
export interface AppOptions {
  /** `accounts` needs `accounts` and `site`; phase 2 lane a wires it. */
  mode: 'local' | 'accounts';
  accounts?: AccountsDeps;
  folder: string;
  folderLabel?: string;
  token: string;
  requireEditorToken?: boolean;
  version: string;
  assets: AssetSource;
  store: RouteStore & {
    subscribe?: (listener: Parameters<ChartEventSource['subscribe']>[0]) => () => void;
  };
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
  const limit = createTokenLimit(options.now ?? Date.now, ({ kind, address }) => {
    logger.warn(
      { remoteAddress: address },
      kind === 'wrong-token' ? 'wrong token' : 'wrong-token limit reached',
    );
  });
  const expected = Buffer.from(options.token);
  const checkToken = (value: string | undefined): boolean => matchesToken(value, expected);
  const tokenRequired = Boolean(options.site || options.requireEditorToken);
  const presence = options.presence ?? createPresence(options.now ?? Date.now);

  app.use(async (c, next) => {
    c.set('member', null);
    await next();
  });
  app.use(requestId({ limitLength: 128 }));
  app.use(requestLogger(logger));
  app.use(securityHeaders());
  app.use(refusalLogger(logger, options.site));
  app.use(hostGuard(options.site));
  if (options.site) app.use(limitGuard({ site: options.site, limit }));
  app.use(originGuard(options.site));
  app.use(
    tokenGuard({
      checkToken,
      tokenRequired,
      public: options.site ? { site: options.site, limit } : undefined,
    }),
  );
  if (options.site)
    app.use(signInGuard({ token: options.token, checkToken, site: options.site, limit }));
  app.use(requestBodyLimit(options.maxBodyBytes));

  mountResourceRoutes(app, options, { presence, logger, tokenRequired });
  mountAssetRoutes(app, options, checkToken, limit);
  installErrorHandlers(app, logger);

  return app;
}

/** Warns once per client for host and API refusals. */
function refusalLogger(logger: Logger, site?: Site): MiddlewareHandler<AppEnv> {
  const warned = new Set<string>();
  return async (c, next) => {
    await next();
    const status = c.res.status;
    if (status !== 421 && status !== 403) return;
    const address = clientAddress(c, site);
    if (warned.has(address)) return;
    if (warned.size >= 1024) warned.clear();
    warned.add(address);
    logger.warn(
      { remoteAddress: address, status },
      site ? 'request refused' : 'local request refused',
    );
  };
}

function requestBodyLimit(maxBodyBytes?: number): MiddlewareHandler<AppEnv> {
  return bodyLimit({
    maxSize: maxBodyBytes ?? MAX_PROJECT_BYTES + 65_536,
    onError: () => {
      // parseProject's refusal sentence is not exported by core.
      throw new ImportRefusedError('Choose a Studio project smaller than 20 MB.');
    },
  });
}

function mountResourceRoutes(
  app: App,
  options: AppOptions,
  dependencies: { presence: Presence; logger: Logger; tokenRequired: boolean },
): void {
  const { presence, logger, tokenRequired } = dependencies;
  app.route('/', healthRoutes(options.version));
  app.route(
    '/_studio/v1',
    chartRoutes(options.store, { now: options.now ?? Date.now, requireRevision: false }),
  );
  app.route('/_studio/v1', presenceRoutes(presence));
  mountEventRoutes(app, options, presence);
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
        token: tokenRequired ? options.token : null,
      }),
    );
}

function mountEventRoutes(app: App, options: AppOptions, presence: Presence): void {
  const subscribeStore = options.store.subscribe?.bind(options.store);
  if (subscribeStore)
    app.route(
      '/_studio/v1',
      eventRoutes(
        {
          subscribe(listener, member) {
            const unsubscribeStore = subscribeStore(listener);
            const unsubscribePresence = presence.events(member, listener);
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
}

function mountAssetRoutes(
  app: App,
  options: AppOptions,
  checkToken: (value: string | undefined) => boolean,
  limit: TokenLimit,
): void {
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
    app.route('/', signInRoutes({ token: options.token, checkToken, site: options.site, limit }));
  app.route('/', assets);
}

function installErrorHandlers(app: App, logger: Logger): void {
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
    const appError = accountFailure(error) ?? toAppError(error);
    if (appError.code === 'internal') logUnhandledError(logger, error, c.get('requestId'));
    return c.json(envelope(appError, c.get('requestId')), appError.status);
  });
}

function logUnhandledError(logger: Logger, error: Error, requestId: string): void {
  // Error and cause messages may hold secrets; log only their classes, the cause code and stack frames.
  const cause = error.cause instanceof Error ? error.cause : undefined;
  const causeCode =
    cause && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined;
  logger.error(
    {
      requestId,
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

/** The assembled API router type. */
export type App = ReturnType<typeof createApp>;
