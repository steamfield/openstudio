/**
 * Builds the Better Auth instance accounts mode uses for password sign-in and sessions. Its HTTP
 * handler is never mounted: our pages and routes call `auth.api` on the server, so every request
 * still passes our Host, Origin and session guards. Its tables come from our own migration
 * (`db/migrations.ts`); it never creates or alters a table itself.
 */
import { type BetterAuthOptions, betterAuth } from 'better-auth';
import { admin } from 'better-auth/plugins/admin';

/** Sessions last 30 days and slide forward at most once a day. */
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
  database: BetterAuthOptions['database'];
  /** `OPENSTUDIO_SECRET`; signs cookies. */
  secret: string;
  /** The public URL's origin. */
  origin: string;
  /** False only for a loopback `http://` public URL, which drops `Secure` and the `__Host-` prefix. */
  secure: boolean;
  passwords: PasswordHasher;
}

/** The session cookie's name for this transport. */
export function sessionCookieName(secure: boolean): string {
  return secure ? '__Host-openstudio_session' : 'openstudio_session';
}

/** Creates the auth instance; every call to it goes through `auth.api`. */
export function createAuth(options: AuthOptions) {
  const { secure } = options;
  return betterAuth({
    database: options.database,
    secret: options.secret,
    baseURL: options.origin,
    telemetry: { enabled: false },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      password: {
        hash: (password) => options.passwords.hash(password),
        verify: ({ password, hash }) => options.passwords.verify(password, hash),
      },
    },
    session: {
      expiresIn: SESSION_SECONDS,
      updateAge: 24 * 60 * 60,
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
    plugins: [admin({ defaultRole: 'member', adminRoles: ['admin'] })],
  });
}

/** The configured auth instance. */
export type Auth = ReturnType<typeof createAuth>;
