/** Serves the current defaults of a local or shared-token folder. */

import { createRoute } from '@hono/zod-openapi';
import { errorResponse } from '../errors';
import type { LiveFolderSettings } from '../folder-settings/watch';
import { createRouter } from '../router';
import { folderSettingsState } from '../schemas/folder-settings';
import { emptyQuery, jsonContent } from './openapi';

const getSettings = createRoute({
  method: 'get',
  path: '/folder-settings',
  operationId: 'getFolderSettings',
  request: { query: emptyQuery },
  responses: {
    200: { description: 'Current folder defaults', content: jsonContent(folderSettingsState) },
    400: errorResponse('Unknown query key'),
    403: { description: 'Missing or invalid local token (empty body)' },
    421: { description: 'Unrecognized Host (empty body)' },
  },
});

/** Reads the latest state on every request, including after an editor reconnects. */
export function folderSettingsRoutes(settings: LiveFolderSettings) {
  return createRouter().openapi(getSettings, (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(settings.current(), 200);
  });
}
