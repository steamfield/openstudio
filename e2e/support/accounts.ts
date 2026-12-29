/** Built-editor accounts boundary with real setup, invitations and browser form sign-in. */
import { type BrowserContext, test as base } from '@playwright/test';
import {
  type Accounts,
  type LocalServer,
  startLocalServer,
} from '../../apps/web/src/test/local-server-process';

/** Assertions for accounts boundary specs. */
export { expect } from '@playwright/test';

/** A real accounts server with credentials and browser form sign-in. */
export interface AccountsServer extends Omit<LocalServer, 'signIn'> {
  accounts: Accounts;
  /** Signs in on a temporary page, preserving the context's existing editor pages.
   * @throws Browser errors when the form cannot complete, or an error for an unknown member.
   */
  signIn(context: BrowserContext, email: string): Promise<void>;
}

/** Signs in through the served form and keeps the context's authenticated cookies.
 * @throws Browser errors when the form cannot complete, or an error for an unknown member.
 */
async function signIn(origin: string, accounts: Accounts, context: BrowserContext, email: string) {
  const credentials = Object.values(accounts).find((member) => member.email === email);
  if (!credentials) throw new Error(`No fixture member has email ${email}.`);
  const page = await context.newPage();
  try {
    await page.goto(`${origin}/sign-in`);
    await page.getByLabel('Email', { exact: true }).fill(credentials.email);
    await page.getByLabel('Password', { exact: true }).fill(credentials.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL(`${origin}/`);
  } finally {
    await page.close();
  }
}

/** Starts the accounts server with the local build or the standalone editor build.
 * @throws Process, filesystem, HTTP or browser errors when a fixture cannot complete.
 */
export const test = base.extend<{ accounts: AccountsServer }>({
  accounts: async ({}, use) => {
    const assets = process.env.OPENSTUDIO_TEST_ASSETS ?? process.env.STUDIO_TEST_DIST;
    const entry = process.env.OPENSTUDIO_TEST_SERVER;
    if (!assets) throw new Error('The accounts fixture needs the built editor.');
    const server = await startLocalServer(undefined, { assets, entry, accounts: true });
    try {
      const accounts = server.accounts;
      if (!accounts) throw new Error('The accounts server did not return member credentials.');
      await use({
        ...server,
        get publicOrigin() { return server.publicOrigin; },
        accounts,
        signIn: (context, email) => signIn(server.publicOrigin, accounts, context, email),
      });
    } finally {
      await server.dispose();
    }
  },
  baseURL: async ({ accounts }, use) => use(accounts.origin),
});
