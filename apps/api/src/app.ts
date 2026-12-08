/**
 * Assembles the API's middleware, resource routes, OpenAPI document and error handlers. The
 * resulting fetch handler runs through the Bun server or directly in HTTP contract tests.
 */

import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import type { ServerTag } from '@openstudio/library/location';
import { statusFor } from '@openstudio/library/wire';
import type { Context, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requestId } from 'hono/request-id';
import { routePath } from 'hono/route';
import type { AccountsDeps } from './accounts/deps';
import { accountSession, accountsGuard } from './accounts/guard';
import { accountFailure } from './accounts/http-errors';
import { createStreamRegistry, type StreamRegistry } from './accounts/streams';
import { type AssetSource, assetRoutes } from './assets';
import { AppError, envelope, toAppError } from './errors';
import { hostGuard, limitGuard, originGuard, securityHeaders, tokenGuard } from './guards';
import { createLogger, type Logger, requestLogger } from './logging';
import { type McpDeps, mcpRoutes } from './mcp/server';
import { accountPages } from './pages';
import { createPresence, type Presence } from './presence';
import type { Site } from './public-url';
import { type AppEnv, createRouter } from './router';
import { accountRoutes } from './routes/accounts';
import { adminRoutes } from './routes/admin';
import { chartRoutes, type RouteStore } from './routes/charts';
import { type ChartEventSource, type EventOptions, eventRoutes } from './routes/events';
import { healthRoutes } from './routes/health';
import { presenceRoutes } from './routes/presence';
import { signInGuard, signInRoutes } from './sign-in';
import { matchesToken } from './token';
import { clientAddress, createTokenLimit, type TokenLimit } from './token-limit';

/** Dependencies and deployment settings for one server. */
export interface AppOptions {
  /** Accounts mode requires both `accounts` and `site`. */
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

/** Assembles guards and routes for browser sessions or shared-token clients.
 * @throws When accounts mode is missing its accounts services or site.
 */
export function createApp(options: AppOptions) {
  const { logger = createLogger('info') } = options;
  const app = createRouter();
  const { accounts, streams } = accountServices(options);
  const limit = createTokenLimit(options.now ?? Date.now, ({ kind, address }) => {
    logger.warn(
      { remoteAddress: address },
      kind === 'wrong-token' ? 'wrong token' : 'wrong-token limit reached',
    );
  });
  const expected = Buffer.from(accounts ? '' : options.token);
  const checkToken = (value: string | undefined): boolean => matchesToken(value, expected);
  const tokenRequired = Boolean(options.site || options.requireEditorToken);
  const presence = options.presence ?? createPresence(options.now ?? Date.now);

  app.use(requestId({ limitLength: 128 }));
  app.use(requestLogger(logger));
  app.use(securityHeaders());
  app.use(refusalLogger(logger, options.site));
  app.use(hostGuard(options.site));
  installAuthentication(app, options, { accounts, checkToken, tokenRequired, limit });
  app.use(requestBodyLimit(options.maxBodyBytes));

  mountResourceRoutes(app, options, { presence, logger, tokenRequired, streams });
  mountAssetRoutes(app, options, checkToken, limit);
  installErrorHandlers(app, logger);

  return app;
}

/** Composes session cache invalidation and stream revocation for this server.
 * @throws When accounts mode lacks its services or site.
 */
function accountServices(options: AppOptions) {
  const accounts = options.mode === 'accounts' ? options.accounts : undefined;
  if (options.mode === 'accounts' && (!accounts || !options.site))
    throw new Error('Accounts mode needs accounts services and a site.');
  const streams = accounts ? createStreamRegistry() : undefined;
  if (accounts && streams) {
    const accessChanged = accounts.sessions.accessChanged.bind(accounts.sessions);
    accounts.sessions.accessChanged = (userId) => {
      accessChanged(userId);
      streams.closeMember(userId);
    };
  }
  return { accounts, streams };
}

/** Installs either browser-session authentication or the existing token guards. */
function installAuthentication(
  app: App,
  options: AppOptions,
  dependencies: {
    accounts: AccountsDeps | undefined;
    checkToken: (value: string | undefined) => boolean;
    tokenRequired: boolean;
    limit: TokenLimit;
  },
): void {
  const { accounts, checkToken, tokenRequired, limit } = dependencies;
  if (!accounts && options.site) app.use(limitGuard({ site: options.site, limit }));
  app.use(originGuard(options.site));
  if (accounts) app.use(accountsGuard(accounts));
  else {
    app.use(async (c, next) => {
      c.set('member', null);
      await next();
    });
    app.use(
      tokenGuard({
        checkToken,
        tokenRequired,
        public: options.site ? { site: options.site, limit } : undefined,
      }),
    );
    if (options.site)
      app.use(signInGuard({ token: options.token, checkToken, site: options.site, limit }));
  }
}

/** Warns once per client for host and API refusals. */
function refusalLogger(logger: Logger, site?: Site): MiddlewareHandler<AppEnv> {
  const warned = new Set<string>();
  return async (c, next) => {
    const started = performance.now();
    await next();
    const status = c.res.status;
    if (status === 403 && c.res.headers.get('content-type')?.includes('application/json')) {
      const failure = await c.res.clone().json();
      logger.info(
        {
          requestId: c.get('requestId'),
          method: c.req.method,
          route: routePath(c) === '/*' ? '(unmatched)' : routePath(c),
          status,
          code: failure.error.code,
          durationMs: Math.round((performance.now() - started) * 10) / 10,
        },
        'request',
      );
      return;
    }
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

/** Limits request bodies before resource handlers read them. */
function requestBodyLimit(maxBodyBytes?: number): MiddlewareHandler<AppEnv> {
  return bodyLimit({
    maxSize: maxBodyBytes ?? MAX_PROJECT_BYTES + 65_536,
    onError: () => {
      // parseProject's refusal sentence is not exported by core.
      throw new ImportRefusedError('Choose a Studio project smaller than 20 MB.');
    },
  });
}

/** Mounts resources with the deployment authentication policy. */
function mountResourceRoutes(
  app: App,
  options: AppOptions,
  dependencies: {
    presence: Presence;
    logger: Logger;
    tokenRequired: boolean;
    streams?: StreamRegistry;
  },
): void {
  const { presence, logger, tokenRequired } = dependencies;
  app.route('/', healthRoutes(options.version));
  app.route(
    '/_studio/v1',
    chartRoutes(options.store, {
      now: options.now ?? Date.now,
      requireRevision: options.mode === 'accounts',
    }),
  );
  app.route('/_studio/v1', presenceRoutes(presence));
  mountEventRoutes(app, options, presence, dependencies.streams);
  if (options.mode === 'accounts' && options.accounts) {
    app.route('/_studio/v1', accountRoutes(options.accounts));
    app.route('/_studio/v1', adminRoutes(options.accounts));
  }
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
        token: options.mode !== 'accounts' && tokenRequired ? options.token : null,
      }),
    );
}

/** Connects chart, presence and access-change notifications to event streams. */
function mountEventRoutes(
  app: App,
  options: AppOptions,
  presence: Presence,
  streams?: StreamRegistry,
): void {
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
          streams,
        },
      ),
    );
}

/** Mounts account pages ahead of assets with request-specific editor settings. */
function mountAssetRoutes(
  app: App,
  options: AppOptions,
  checkToken: (value: string | undefined) => boolean,
  limit: TokenLimit,
): void {
  const tag: ServerTag | ((c: Context) => ServerTag) =
    options.mode === 'accounts'
      ? (c) => {
          const session = accountSession(c);
          if (!session || !options.site) throw new AppError('internal');
          return {
            token: session.csrf,
            folder: options.site.host,
            version: options.version,
            mode: 'accounts',
          };
        }
      : {
          token: options.token,
          folder: options.folderLabel ?? options.folder,
          version: options.version,
        };
  const assets = assetRoutes(options.assets, tag);

  app.doc31('/openapi.json', {
    openapi: '3.1.0',
    info: { title: 'OpenStudio local API', version: options.version },
  });

  if (options.mode === 'accounts' && options.accounts) {
    app.route('/', accountPages(options.accounts));
    // Unimplemented or unknown account pages must never fall through to the editor.
    for (const path of ['/setup', '/sign-in', '/invite/*', '/reset/*'])
      app.all(path, (c) => c.json(envelope(new AppError('not_found'), c.get('requestId')), 404));
  } else if (options.site)
    app.route('/', signInRoutes({ token: options.token, checkToken, site: options.site, limit }));
  app.route('/', assets);
}

/** Renders typed refusals and logs unexpected failures. */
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

/** Logs diagnostic classes and frames without secret error messages. */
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
