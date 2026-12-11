/**
 * Declares the health probe and its OpenAPI response schema. The app mounts this router
 * outside the versioned resource routes.
 */

import { createRoute, z } from '@hono/zod-openapi';
import { createRouter } from '../router';
import { jsonContent } from './openapi';

const Health = z.object({ version: z.string() }).openapi('Health');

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

export function healthRoutes(version: string) {
  return createRouter().openapi(health, (c) => c.json({ version }, 200));
}
