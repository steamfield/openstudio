/**
 * Builds the Better Auth instance accounts mode uses for password sign-in and sessions. Its HTTP
 * handler is never mounted: our pages and routes call `auth.api` on the server, so every request
 * still passes our Host, Origin and session guards. Organization sign-in starts sessions through
 * a server-only endpoint that has no URL at all. Its tables come from our own migration
 * (`db/migrations.ts`); it never creates or alters a table itself.
 */
import { z } from '@hono/zod-openapi';
import { type BetterAuthOptions, type BetterAuthPlugin, betterAuth } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { admin } from 'better-auth/plugins/admin';
import { SqliteDialect } from 'kysely';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from './input';

/** Without a cap, sessions last 30 days and slide forward at most once a day. */
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
/** How long a signed session cookie answers a check without reading the database. */
export const SESSION_CACHE_SECONDS = 5 * 60;

/** Argon2id from the runtime, injected by `main.ts` so this module stays runtime-free. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

/** What the auth instance needs from start-up. */
export interface AuthOptions {
  /** The open `bun:sqlite` Database, also passed to the app as its `SqlDatabase`. */
  database: SqliteHandle;
  /** `OPENSTUDIO_SECRET`; signs cookies. */
  secret: string;
  /** The public URL's origin. */
  origin: string;
  /** False only for a loopback `http://` public URL, which drops `Secure` and the `__Host-` prefix. */
  secure: boolean;
  /** Ends every session this many hours after sign-in, however active it is. */
  sessionHours?: number;
  passwords: PasswordHasher;
}

/** The part of `bun:sqlite`'s Database that Better Auth's queries use. */
export interface SqliteHandle {
  prepare(sql: string): {
    columnNames: string[];
    all(...params: never[]): unknown[];
    run(...params: never[]): { changes: number; lastInsertRowid: number | bigint };
    iterate(...params: never[]): IterableIterator<unknown>;
  };
  close(): void;
}

/**
 * Better Auth's database option for our handle. Its own `bun:sqlite` path holds BEGIN across
 * awaits (admin `createUser`), and our synchronous `inTransaction` and raw writes share the same
 * connection, so they would fail inside it or join it. With `transaction: false` every Better
 * Auth statement commits on its own and our transactions stay the only ones on the handle.
 */
function authDatabase(handle: SqliteHandle): BetterAuthOptions['database'] {
  const database = {
    close: () => handle.close(),
    prepare(sql: string) {
      const statement = handle.prepare(sql);
      return {
        reader: statement.columnNames.length > 0,
        all: (params: readonly unknown[]) => statement.all(...(params as never[])),
        run: (params: readonly unknown[]) => statement.run(...(params as never[])),
        iterate: (params: readonly unknown[]) => statement.iterate(...(params as never[])),
      };
    },
  };
  return { dialect: new SqliteDialect({ database }), type: 'sqlite', transaction: false };
}

/** The session cookie's name for this transport. */
export function sessionCookieName(secure: boolean): string {
  return secure ? '__Host-openstudio_session' : 'openstudio_session';
}

/** Creates the auth instance; every call to it goes through `auth.api`. */
export function createAuth(options: AuthOptions) {
  const { secure, sessionHours } = options;
  return betterAuth({
    database: authDatabase(options.database),
    secret: options.secret,
    baseURL: options.origin,
    telemetry: { enabled: false },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      password: {
        hash: (password) => options.passwords.hash(password),
        verify: ({ password, hash }) => options.passwords.verify(password, hash),
      },
    },
    session: {
      expiresIn: sessionHours === undefined ? SESSION_SECONDS : sessionHours * 60 * 60,
      updateAge: 24 * 60 * 60,
      disableSessionRefresh: sessionHours !== undefined,
      cookieCache: { enabled: true, maxAge: SESSION_CACHE_SECONDS, refreshCache: false },
    },
    advanced: {
      // Better Auth prepends __Secure- to any name when this is on, __Host- names included;
      // the names below carry the prefix themselves and `secure` sets the attribute.
      useSecureCookies: false,
      cookiePrefix: 'openstudio',
      defaultCookieAttributes: { httpOnly: true, secure, sameSite: 'strict', path: '/' },
      cookies: {
        session_token: { name: sessionCookieName(secure) },
        session_data: { name: `${sessionCookieName(secure)}_data` },
      },
    },
    plugins: [admin({ defaultRole: 'member', adminRoles: ['admin'] }), memberSessions()],
  });
}

/**
 * Adds `auth.api.createMemberSession`, which starts a session for an existing member that the
 * caller has already authenticated. It is server-only, so Better Auth never routes a request to
 * it; only our organization sign-in calls it, after the provider's ID token checked out.
 */
function memberSessions() {
  return {
    id: 'openstudio-member-sessions',
    endpoints: {
      createMemberSession: createAuthEndpoint.serverOnly(
        { method: 'POST', body: z.object({ userId: z.string() }) },
        async (ctx) => {
          const user = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
          if (!user)
            throw APIError.from('NOT_FOUND', { message: 'No such member.', code: 'NO_MEMBER' });
          const session = await ctx.context.internalAdapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ user });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}

/** The configured auth instance. */
export type Auth = ReturnType<typeof createAuth>;
