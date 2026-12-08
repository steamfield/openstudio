/** Verifies the System handler enforces its role contract without admin middleware. */
import { afterAll, expect, test } from 'bun:test';
import { ForbiddenError } from '@openstudio/library/errors';
import { createRouter } from '../../src/router';
import { systemRoutes } from '../../src/routes/system';
import { accountsDeps } from '../helpers/accounts';

const accounts = accountsDeps();
afterAll(() => accounts.db.close());

test('the handler itself refuses a member before reading System facts', async () => {
  const app = createRouter();
  app.use('*', async (c, next) => {
    c.set('member', { id: 'lin', name: 'Lin', email: 'lin@example.org', role: 'member' });
    await next();
  });
  app.onError((error, c) =>
    c.json({ forbidden: error instanceof ForbiddenError, message: error.message }, 403),
  );
  app.route(
    '/',
    systemRoutes({
      accounts,
      folder: '/must-not-be-read',
      version: 'test',
      operations: {
        backupDirectory: '/backups',
        docker: false,
        system: { startedAt: 1000, rssBytes: () => 52428800, diskSpace: async () => null },
      },
    }),
  );
  const response = await app.request('/admin/system');
  expect([response.status, await response.json()]).toEqual([
    403,
    { forbidden: true, message: 'Your role does not allow this.' },
  ]);
});
