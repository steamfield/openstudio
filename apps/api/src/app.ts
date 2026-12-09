/**
 * Assembles the API's middleware, resource routes, OpenAPI document and error handlers. The
 * resulting fetch handler runs through the Bun server or directly in HTTP contract tests.
 */

import { ImportRefusedError } from '@openstudio/core/errors';
import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import type { ServerTag } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import { statusFor } from '@openstudio/library/wire';
import type { Context, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requestId } from 'hono/request-id';
import type { AccountsDeps } from './accounts/deps';
import { accountsGuard } from './accounts/guard';
import { accountFailure } from './accounts/http-errors';
import { createStreamRegistry, type StreamRegistry } from './accounts/streams';
import { type AssetSource, assetRoutes } from './assets';
import { assistantFailure } from './assistant-proxy/errors';
import { type Attribution, createAttribution } from './attribution/attribution';
import type { Backups } from './backup';
import { AppError, envelope, toAppError } from './errors';
import { createServerGeography, type ServerGeography } from './geography';
import { hostGuard, limitGuard, originGuard, securityHeaders, tokenGuard } from './guards';
import { createLogger, type Logger, logUnhandledError, requestLogger } from './logging';
import { type McpDeps, mcpRoutes } from './mcp/server';
import { accountPages } from './pages';
import { createPresence, type Presence } from './presence';
import type { Site } from './public-url';
import { type AppEnv, createRouter } from './router';
import { accountRoutes } from './routes/accounts';
import { adminRoutes } from './routes/admin';
import { assistantSettingsRoutes } from './routes/assistant-settings';
import { assistantTurnRoutes } from './routes/assistant-turn';
import { assistantUsageRoutes } from './routes/assistant-usage';
import { backupRoutes } from './routes/backups';
import { chartRoutes, type RouteStore } from './routes/charts';
import { type ChartEventSource, type EventOptions, eventRoutes } from './routes/events';
import { healthRoutes } from './routes/health';
import { presenceRoutes } from './routes/presence';
import { systemRoutes } from './routes/system';
import { themeRoutes } from './routes/themes';
import { signInGuard, signInRoutes } from './sign-in';
import type { SystemDeps } from './system';
import { matchesToken } from './token';
import { clientAddress, createTokenLimit, type TokenLimit } from './token-limit';

/** Shared operational services for an accounts server. */
export type OperationsDeps = {
  system: SystemDeps;
  backups?: Backups;
  backupDirectory: string;
  docker: boolean;
};

/** Dependencies and deployment settings for one server. */
export interface AppOptions {
  /** Accounts mode requires both `accounts` and `site`. */
  mode: 'local' | 'accounts';
  accounts?: AccountsDeps;
  operations?: OperationsDeps;
  folder: string;
  folderLabel?: string;
  token: string;
  requireEditorToken?: boolean;
  version: string;
  assets: AssetSource;
  store: RouteStore & {
    subscribe?: (listener: Parameters<ChartEventSource['subscribe']>[0]) => () => void;
  };
  /** Accounts mode serves theme routes over this store. */
  themes?: ThemeStore;
  events?: Omit<EventOptions, 'heartbeatMs'>;
  now?: () => number;
  logger?: Logger;
  maxBodyBytes?: number;
  /** Which editor tab has which chart open; one per server. */
  presence?: Presence;
  mcp?: Omit<
    McpDeps,
    'store' | 'logger' | 'token' | 'openChart' | 'requestOpen' | 'attribution' | 'boundaries'
  >;
  /** The MCP tools' bundled boundary sets; one per server, loading with `loadGeography` unless given. */
  geography?: ServerGeography;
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
  app.use(requestBodyLimit(options));

  const derivedOptions = { ...options, accounts };
  mountResourceRoutes(app, derivedOptions, {
    presence,
    logger,
    tokenRequired,
    streams,
    attribution: accounts ? createAttribution(accounts.db, { logger }) : undefined,
  });
  mountAssetRoutes(app, derivedOptions, checkToken, limit);
  installErrorHandlers(app, logger);

  return app;
}

/** Composes session cache invalidation and stream revocation for this server.
 * @throws When accounts mode lacks its services or site.
 */
function accountServices(options: AppOptions) {
  const deps = options.mode === 'accounts' ? options.accounts : undefined;
  if (options.mode === 'accounts' && (!deps || !options.site))
    throw new Error('Accounts mode needs accounts services and a site.');
  if (!deps) return { accounts: undefined, streams: undefined };
  const streams = createStreamRegistry();
  const accessChanged = deps.sessions.accessChanged.bind(deps.sessions);
  const sessions = {
    ...deps.sessions,
    async signOut(headers: Headers) {
      const response = await deps.sessions.signOut(headers);
      if (response.sessionId) streams.closeSession(response.sessionId);
      return response;
    },
    accessChanged(userId: string) {
      accessChanged(userId);
      streams.closeMember(userId);
    },
  };
  const accounts = { ...deps, sessions };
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
      c.set('session', null);
      c.set('backupKey', false);
      c.set('sessionStartedAt', 0);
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
    await next();
    const status = c.res.status;
    if (status === 403 && c.res.headers.get('content-type')?.includes('application/json')) return;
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
function requestBodyLimit(options: AppOptions): MiddlewareHandler<AppEnv> {
  const limit = bodyLimit({
    maxSize: options.maxBodyBytes ?? MAX_PROJECT_BYTES + 65_536,
    onError: () => {
      // parseProject's refusal sentence is not exported by core.
      throw new ImportRefusedError('Choose a Studio project smaller than 20 MB.');
    },
  });
  return (c, next) => {
    // Font uploads have a smaller route limit and their own refusal sentence.
    if (
      options.mode === 'accounts' &&
      options.themes &&
      c.req.method === 'POST' &&
      c.req.path === '/_studio/v1/theme-assets'
    )
      return next();
    return limit(c, next);
  };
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
    attribution?: Attribution;
  },
): void {
  const { presence, logger } = dependencies;
  app.route('/', healthRoutes(options.version));
  app.route(
    '/_studio/v1',
    chartRoutes(options.store, {
      now: options.now ?? Date.now,
      attribution: dependencies.attribution,
      requireRevision: options.mode === 'accounts',
    }),
  );
  if (options.mode === 'accounts' && options.themes)
    app.route('/_studio/v1', themeRoutes(options.themes));
  app.route('/_studio/v1', presenceRoutes(presence));
  mountEventRoutes(app, options, presence, dependencies.streams);
  if (options.mode === 'accounts' && options.accounts) {
    app.route('/_studio/v1', accountRoutes(options.accounts));
    app.route('/_studio/v1', adminRoutes(options.accounts));
    app.route('/_studio/v1', assistantSettingsRoutes(options.accounts));
    app.route(
      '/_studio/v1',
      assistantTurnRoutes(options.accounts, { logger, heartbeatMs: 15_000 }),
    );
    app.route('/_studio/v1', assistantUsageRoutes(options.accounts));
    if (options.operations) {
      app.route(
        '/_studio/v1',
        systemRoutes({
          accounts: options.accounts,
          operations: options.operations,
          folder: options.folder,
          folderLabel: options.folderLabel,
          version: options.version,
        }),
      );
      if (options.operations.backups)
        app.route('/_studio/v1', backupRoutes(options.operations.backups));
    }
  }
  mountMcpRoutes(app, options, dependencies);
}

/** Mounts the MCP endpoint when the server has one, with this server's boundary sets. */
function mountMcpRoutes(
  app: App,
  options: AppOptions,
  dependencies: {
    presence: Presence;
    logger: Logger;
    tokenRequired: boolean;
    attribution?: Attribution;
  },
): void {
  if (!options.mcp) return;
  const { presence, logger, tokenRequired } = dependencies;
  app.route(
    '/mcp',
    mcpRoutes({
      ...options.mcp,
      origin: options.site?.origin ?? options.mcp.origin,
      openChart: presence.openChart,
      requestOpen: presence.requestOpen,
      store: options.store,
      attribution: dependencies.attribution,
      logger,
      token: options.mode !== 'accounts' && tokenRequired ? options.token : null,
      boundaries: options.geography ?? createServerGeography(),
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
  const tag: ServerTag | ((c: Context<AppEnv>) => ServerTag) =
    options.mode === 'accounts'
      ? (c) => {
          const session = c.get('session');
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
    const appError = assistantFailure(error) ?? accountFailure(error) ?? toAppError(error);
    if (appError.code === 'internal' || appError.code === 'backup_failed')
      logUnhandledError(logger, error, c.get('requestId'));
    return c.json(envelope(appError, c.get('requestId')), appError.status);
  });
}

/** The assembled API router type. */
export type App = ReturnType<typeof createApp>;
