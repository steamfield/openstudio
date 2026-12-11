/** Supplies OpenAPI content, empty queries and shared refusal responses for server routes. */
import { z } from '@hono/zod-openapi';
import { errorResponse } from '../errors';

/** Declares a schema as JSON request or response content. */
export function jsonContent<T>(schema: T) {
  return { 'application/json': { schema } };
}

/** Refuses every query parameter on routes with no query inputs. */
export const emptyQuery = z.strictObject({});

/** Documents refusals shared by account reads and writes. */
export const accountRefusals = {
  400: errorResponse('Invalid input or query'),
  401: errorResponse('signed_out: sign in again'),
  503: errorResponse('setup_required: complete server setup'),
  500: errorResponse('Unexpected account failure'),
};

/** Documents account writes that also require CSRF verification. */
export const accountWriteRefusals = {
  ...accountRefusals,
  403: errorResponse('csrf: refresh the page and retry'),
};

/** Documents account writes that require a JSON body. */
export const accountBodyRefusals = {
  ...accountWriteRefusals,
  415: errorResponse('Expected application/json'),
};

/** Documents refusals shared by member and invite administration. */
export const adminRefusals = {
  ...accountRefusals,
  403: errorResponse('forbidden: only admins can manage members and invites'),
};

/** Documents member and invite writes with CSRF verification. */
export const adminWriteRefusals = {
  ...adminRefusals,
  403: errorResponse(
    'csrf: refresh the page and retry; forbidden: only admins can manage members and invites',
  ),
};

/** Documents admin writes that target an existing member. */
export const adminTargetRefusals = {
  ...adminWriteRefusals,
  404: errorResponse('Member no longer exists'),
};

/** Documents refusals shared by assistant configuration routes. */
export const assistantRefusals = {
  400: errorResponse('Invalid input or query'),
  401: errorResponse('Sign in again'),
  500: errorResponse('Unexpected assistant failure'),
  503: errorResponse('Complete setup or enter the provider key again'),
};

/** Documents assistant settings restricted to administrators. */
export const assistantAdminRefusals = {
  ...assistantRefusals,
  403: errorResponse('Only admins may manage assistant settings'),
};

/** Documents refusals shared by assistant usage reports. */
export const usageRefusals = {
  400: errorResponse('Invalid query or week'),
  401: errorResponse('Sign in again'),
  500: errorResponse('Unexpected usage failure'),
  503: errorResponse('Complete server setup'),
};

/** Documents refusals for administrator System status reads. */
export const systemRefusals = {
  400: errorResponse('Invalid query'),
  401: errorResponse('Sign in again'),
  403: errorResponse('Only admins can read server status'),
  500: errorResponse('Unexpected system failure'),
  503: errorResponse('Complete server setup'),
};
