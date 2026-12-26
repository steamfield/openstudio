/** Describes the settings state shared by the local server and editor. */

import { z } from '@hono/zod-openapi';
import { CHART_HEIGHT_RANGE } from '@openstudio/core/operations/layout';
import { FOLDER_WIDTH_RANGE } from '@openstudio/library/folder-settings';

const theme = z
  .object({
    format: z.literal('openstudio-theme'),
    version: z.literal(1),
    id: z.string(),
    name: z.string(),
    config: z.looseObject({}),
    fonts: z.array(
      z.object({
        family: z.string(),
        weight: z.string(),
        style: z.enum(['normal', 'italic']),
        assetId: z.string(),
        data: z.string().optional(),
      }),
    ),
    footer: z.object({ attribution: z.boolean(), brand: z.string().optional() }),
  })
  .openapi('StudioTheme');

/** The usable settings, resolved theme and any standing problem with either file. */
export const folderSettingsState = z
  .object({
    settings: z.object({
      theme: z.string().optional(),
      width: z.int().min(FOLDER_WIDTH_RANGE.min).max(FOLDER_WIDTH_RANGE.max).optional(),
      height: z.int().min(CHART_HEIGHT_RANGE.min).max(CHART_HEIGHT_RANGE.max).optional(),
      place: z.string().optional(),
    }),
    theme: theme.nullable(),
    problem: z.string().nullable(),
  })
  .openapi('FolderSettingsState');
