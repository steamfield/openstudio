/** Shared fixtures for the server themes browser tests: the Ledger theme, shared accounts servers, theme records and the ready and remount helpers. */

import type { StudioTheme } from '@openstudio/core/theme/types';
import { expect } from 'vitest';
import { sharedAccountsServer } from '../test/shared-server';
import { herald } from '../test/theme-editor';

export const ledger: StudioTheme = { ...structuredClone(herald), id: 'ledger', name: 'Ledger' };

export const heraldServer = sharedAccountsServer([herald]);

export function record(theme: StudioTheme, revision = 1) {
  return {
    meta: {
      id: theme.id,
      name: theme.name,
      revision,
      updatedAt: expect.any(Number),
      status: 'ok',
      assetIds: [...new Set(theme.fonts.map(({ assetId }) => assetId))],
      editable: true,
    },
    body: JSON.stringify(theme),
  };
}
