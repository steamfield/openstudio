/** Runs the filing contract over an authenticated HTTP session, including admin-only purge. */
import { describe, expect, it } from 'bun:test';
import { createHttpStore } from '@openstudio/library/http-store';
import { describeProjectStore } from '@openstudio/library/test/describe-project-store';
import { tokenHolder } from '@openstudio/library/test/store-token';
import { fixture } from './fixture';

describeProjectStore({ describe, it, expect }, async () => {
  const { browsers, app, deps } = await fixture();
  const { cookie, csrf } = browsers.ada;
  return createHttpStore(deps.site.origin, {
    token: tokenHolder(csrf, async () => null),
    fetch: Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        headers.set('cookie', cookie);
        headers.set('host', deps.site.host);
        return app.request(String(input), { ...init, headers });
      },
      fetch,
    ),
  });
});
