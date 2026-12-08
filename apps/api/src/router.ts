/**
 * Creates OpenAPI routers with the API's shared validation hook. Route modules use this
 * factory so rejected inputs reach the same error envelope as other failures.
 */

import { OpenAPIHono } from '@hono/zod-openapi';
import type { RequestIdVariables } from 'hono/request-id';
import type { SignedIn } from './accounts/sessions';
import type { Member } from './accounts/types';
import { BadRequestError, type Issue } from './errors';

/**
 * Request variables include the signed-in member and browser session, or null outside accounts
 * mode. The session check start time lets event registration detect concurrent revocations.
 */
export type AppEnv = {
  Variables: RequestIdVariables & {
    backupKey: boolean;
    member: Member | null;
    session: SignedIn | null;
    sessionStartedAt: number;
  };
  Bindings: { remoteAddress?: string };
};

/**
 * Every router comes from here. The validation hook lives on each OpenAPIHono instance, not on the
 * app it's mounted into, so a router built with `new OpenAPIHono()` would answer invalid input
 * with Hono's plain-text 400 instead of the error envelope.
 */
export function createRouter(): OpenAPIHono<AppEnv> {
  return new OpenAPIHono<AppEnv>({
    defaultHook: (result) => {
      if (!result.success) {
        const issues: Issue[] = result.error.issues.map((issue) => ({
          path: [result.target, ...issue.path].join('.'),
          message: issue.message,
        }));
        throw new BadRequestError(issues);
      }
    },
  });
}
