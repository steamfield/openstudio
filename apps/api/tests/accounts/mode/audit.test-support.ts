/** Accounts servers for the audit trail's tests, which collect every entry the server records. */
import { afterEach, expect } from 'bun:test';
import { createMemoryStore } from '@openstudio/library/memory-store';
import type { OidcSettings } from '../../../src/accounts/oidc/settings';
import type { Member } from '../../../src/accounts/types';
import { type AppOptions, createApp } from '../../../src/app';
import type { AssistantDeps } from '../../../src/assistant-proxy/deps';
import type { Audit, AuditAction, AuditEntry } from '../../../src/audit';
import { createLogger } from '../../../src/logging';
import {
  accountsDeps,
  addMember,
  type Browser,
  PASSWORD,
  SETUP_CODE,
  setUp,
  signIn,
} from '../../helpers/accounts';
import { type ProviderIdentity, startProvider } from '../../pages/oidc-provider';

/** Closers for what a test opened; they run last-opened first after each test. */
export const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

/** The client's address as the trusted proxy forwards it. */
export const ADDRESS = '203.0.113.7';

/** The id every request from the test's client carries. */
export const REQUEST_ID = 'audit-request';

/** A password no fixture member starts with. */
export const NEW_PASSWORD = 'a different long password';

/** The client registration the test's identity provider expects. */
export const CLIENT = { clientId: 'studio', clientSecret: 'client-secret-value' };

/** The entry a request from the test's client leaves. */
export function entry(
  action: AuditAction,
  actor: Member | AuditEntry['actor'],
  rest: Pick<AuditEntry, 'target' | 'detail'> = {},
): AuditEntry {
  return {
    action,
    actor: actor && { id: actor.id, email: actor.email },
    ...rest,
    address: ADDRESS,
    requestId: REQUEST_ID,
  };
}

/**
 * An accounts server behind a trusted proxy, with Ada as its admin unless `setup` is false. `demo`
 * adds the request-access pages.
 */
export async function server(
  options: {
    setup?: boolean;
    demo?: boolean;
    connect?: AssistantDeps['connect'];
    /** Replaces the collector `recorded` reads. */
    audit?: Audit;
    oidc?: OidcSettings;
    backupKey?: string;
  } & Partial<Pick<AppOptions, 'store' | 'publishing' | 'operations'>> = {},
) {
  const { setup = true, demo = false, connect, audit, oidc, backupKey, ...app } = options;
  const deps = accountsDeps({ connect });
  cleanup.push(() => deps.db.close());
  deps.site.trustProxy = true;
  if (audit) deps.audit = audit;
  Object.assign(deps, { oidc, backupKey });
  if (demo) deps.site.editorPath = '/app/';
  if (setup) await setUp(deps);
  const studio = createApp({
    mode: 'accounts',
    accounts: deps,
    site: deps.site,
    token: '',
    folder: '/desk',
    version: 'test',
    store: createMemoryStore(),
    assets: { embedded: new Map() },
    logger: createLogger('silent'),
    ...app,
  });
  const send = (path: string, init: RequestInit = {}) =>
    studio.request(
      path.startsWith('http') ? path : `${deps.site.origin}${path}`,
      {
        ...init,
        headers: {
          host: deps.site.host,
          origin: deps.site.origin,
          'x-forwarded-for': `198.51.100.1, ${ADDRESS}`,
          'x-request-id': REQUEST_ID,
          ...Object.fromEntries(new Headers(init.headers)),
        },
      },
      { remoteAddress: '10.0.0.1' },
    );
  return {
    deps,
    send,
    post: (path: string, form: Record<string, string> = {}, cookie = '') =>
      send(path, { method: 'POST', headers: { cookie }, body: new URLSearchParams(form) }),
    api: (who: Browser, method: string, path: string, body?: unknown) =>
      send(`/_studio/v1${path}`, {
        method,
        headers: {
          ...signed(who),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    /** The entries since the last call. */
    recorded: () => deps.audited.splice(0),
  };
}

/** One running test server. */
export type Server = Awaited<ReturnType<typeof server>>;

/** A server with Ada signed in and Bea as a plain member. */
export async function staffed(options: Parameters<typeof server>[0] = {}) {
  const s = await server(options);
  const bea = await addMember(s.deps, { name: 'Bea', email: 'bea@example.org' });
  const ada = await signIn(s.deps, 'ada@example.org');
  return { ...s, ada, bea };
}

/** Starts an identity provider and the server settings that make it the only way in. */
export function identityProvider(settings: Partial<OidcSettings> = {}, discoveryStatus = 200) {
  const provider = startProvider({ ...CLIENT, discoveryStatus });
  cleanup.push(() => provider.stop());
  const oidc: OidcSettings = { issuer: provider.issuer, ...CLIENT, only: true, ...settings };
  return { provider, oidc };
}

/** The headers a signed-in browser's page sends. */
export function signed(who: Browser) {
  return { cookie: who.cookie, 'x-openstudio-token': who.csrf };
}

/** Walks one whole organization sign-in and returns the callback's response. */
export async function organizationSignIn(
  s: Server,
  provider: ReturnType<typeof startProvider>,
  identity: ProviderIdentity,
) {
  const started = await s.post('/sign-in/oidc');
  expect(started.status).toBe(303);
  const cookie = started.headers.getSetCookie()[0]?.split(';')[0] ?? '';
  const url = await provider.authorize(started.headers.get('location') ?? '', identity);
  return s.send(url, { headers: { cookie } });
}

/** A member's stored row, by email. */
export function memberNamed(s: Server, email: string): Member {
  const row = s.deps.db
    .prepare<Member, [string]>('SELECT id, name, email, role FROM "user" WHERE email = ?')
    .get(email);
  if (!row) throw new Error(`No member has the email ${email}.`);
  return row;
}

/** Someone the identity provider vouches for who isn't a member. */
export const bo = { sub: 'bo-subject', email: 'bo@example.org', email_verified: true };

/** The setup form filled in correctly. */
export const setupForm = {
  code: SETUP_CODE,
  name: 'Ada',
  email: 'ada@example.org',
  password: PASSWORD,
  workspace: 'Metro Desk',
};

const requestForm = {
  name: 'Rae',
  email: 'rae@example.org',
  organization: 'Valley Ledger',
  note: 'County election results',
};

/** Sends an access request and returns its private path and its id. */
export async function requestAccess(s: Server, ada: Browser) {
  const path = (await s.post('/request-access', requestForm)).headers.get('location') ?? '';
  const { requests } = await (await s.api(ada, 'GET', '/admin/access-requests')).json();
  return { path, id: String(requests[0].id) };
}
