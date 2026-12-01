import type { OpenAPIHono } from '@hono/zod-openapi';
import type { ChartStore } from '@openstudio/library/types';
import type { Logger } from '../logging';
import { type AppEnv, createRouter } from '../router';

export function chartRoutes(
  _store: ChartStore & { misnamed?(): Promise<string[]> },
  _options: { now: () => number; logger: Logger },
): OpenAPIHono<AppEnv> {
  return createRouter();
}
