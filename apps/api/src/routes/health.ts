/**
 * Declares the health probe and its OpenAPI response schema. The app mounts this router
 * outside the versioned resource routes.
 */

import { createRoute, z } from '@hono/zod-openapi';
import { createRouter } from '../router';
import { jsonContent } from './openapi';

const Health = z
  .object({ version: z.string(), folder: z.string().optional(), build: z.string().optional() })
  .openapi('Health');

/** What tells a command on this computer that it has found its folder's server. */
export interface ServerIdentity {
  /** The served folder's real path. */
  folder: string;
  build: string;
}

const health = createRoute({
  method: 'get',
  path: '/_studio/v1/health',
  operationId: 'health',
  responses: {
    200: {
      description: 'The server is up',
      content: jsonContent(Health),
    },
  },
});

/**
 * Builds the health probe. It needs no credentials, so it names the folder only to requests made
 * to the loopback address.
 * @param identity - Unset for a server with a public address, whose proxy can make any request
 * look local. The probe then answers with the version alone.
 */
export function healthRoutes(version: string, identity?: ServerIdentity) {
  return createRouter().openapi(health, (c) => {
    const local = /^127\.0\.0\.1(:\d+)?$/.test(c.req.header('host') ?? '');
    return c.json({ version, ...(local ? identity : undefined) }, 200);
  });
}
