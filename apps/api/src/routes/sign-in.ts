/** The admin router checks the role before reading these requests. */
import { createRoute, z } from '@hono/zod-openapi';
import type { AccountsDeps } from '../accounts/deps';
import { setSignInEnabled, signInSettings } from '../accounts/oidc/settings';
import { recordRequest } from '../audit';
import { errorResponse } from '../errors';
import { createRouter } from '../router';
import { adminRefusals, adminWriteRefusals, emptyQuery, jsonContent } from './openapi';

const path = '/admin/sign-in';
const response = {
  description: 'Organization sign-in settings',
  content: jsonContent(
    z.object({
      issuer: z.string().nullable(),
      callback: z.string(),
      enabled: z.boolean(),
      only: z.boolean(),
    }),
  ),
};
const read = createRoute({
  path,
  method: 'get',
  operationId: 'getSignInSettings',
  request: { query: emptyQuery },
  responses: { 200: response, ...adminRefusals },
});
const write = createRoute({
  path,
  method: 'put',
  operationId: 'setSignInEnabled',
  request: {
    query: emptyQuery,
    body: { required: true, content: jsonContent(z.strictObject({ enabled: z.boolean() })) },
  },
  responses: {
    200: response,
    ...adminWriteRefusals,
    403: errorResponse(
      "csrf: refresh the page and retry; forbidden: only admins can change this, and nobody can while the server's settings require organization sign-in",
    ),
    415: errorResponse('Expected a JSON body.'),
  },
});

/** Register only under the guarded accounts admin router. */
export function signInRoutes(deps: AccountsDeps) {
  const router = createRouter();
  router.openapi(read, (c) => c.json(signInSettings(deps), 200));
  router.openapi(write, (c) => {
    const before = signInSettings(deps);
    const saved = setSignInEnabled(deps, c.req.valid('json').enabled);
    if (saved.enabled !== before.enabled)
      recordRequest(deps, c, {
        action: 'sign_in_settings_changed',
        detail: { enabled: saved.enabled },
      });
    return c.json(saved, 200);
  });
  return router;
}
