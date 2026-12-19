/** Checks administrator authorization through a real Hono route and production envelopes. */
import { expect, it } from 'bun:test';
import { requestId } from 'hono/request-id';
import { installErrorHandlers } from '../../src/error-handlers';
import { createLogger } from '../../src/logging';
import { createRouter } from '../../src/router';
import { requireAdmin } from '../../src/routes/require-admin';

/** Builds a protected route with the member supplied at the HTTP boundary. */
function protectedRoute(message?: string) {
  const app = createRouter();
  app.use(requestId());
  app.use(async (c, next) => {
    const member = c.req.header('x-test-member');
    if (member) c.set('member', JSON.parse(member));
    await next();
  });
  app.use('/admin', requireAdmin(message));
  app.get('/admin', (c) => c.json({ allowed: true }));
  installErrorHandlers(app, createLogger('silent'));
  return app;
}

it.each(['admin', 'member', 'editor', null])(
  'allows only an administrator with role %j',
  async (role) => {
    const app = protectedRoute();
    const response = await app.request('/admin', {
      headers: {
        'x-request-id': 'admin-test',
        ...(role === null
          ? {}
          : {
              'x-test-member': JSON.stringify({
                id: 'lin',
                name: 'Lin',
                email: 'lin@example.org',
                role,
              }),
            }),
      },
    });
    expect([response.status, await response.json()]).toEqual(
      role === 'admin'
        ? [200, { allowed: true }]
        : [
            403,
            {
              error: {
                code: 'forbidden',
                message: 'Your role does not allow this.',
                requestId: 'admin-test',
              },
            },
          ],
    );
  },
);

it('uses the route refusal message when no member is present', async () => {
  const app = protectedRoute('Only admins can read this report.');
  const response = await app.request('/admin', { headers: { 'x-request-id': 'admin-test' } });
  expect([response.status, await response.json()]).toEqual([
    403,
    {
      error: {
        code: 'forbidden',
        message: 'Only admins can read this report.',
        requestId: 'admin-test',
      },
    },
  ]);
});
