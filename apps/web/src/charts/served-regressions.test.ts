/** Covers startup maintenance at the served-store boundary. */
import { createHttpStore } from '@openstudio/library/http-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, it } from 'vitest';
import { LEGACY_DRAFT_KEY, legacyStorage } from '../test/legacy-storage';
import { bootstrapLibrary } from './bootstrap';

it('server bootstrap skips migration, seeding and client purge', async () => {
  const requests: string[] = [];
  const store = createHttpStore('https://studio.example.org', {
    fetch: async (input) => {
      requests.push(String(input));
      return Response.json({ charts: [], misnamed: [], purged: 0 });
    },
    token: { currentToken: () => 'csrf', refreshToken: async () => null },
  });
  const storage = legacyStorage({ [LEGACY_DRAFT_KEY]: chartFixture('legacy').body });
  const opened = {
    store,
    unavailableReason: null,
    location: { kind: 'server', host: 'studio.example.org' },
  } as const;
  const themes = { themes: createMemoryThemeStore(), themesUnavailableReason: null };
  const result = await bootstrapLibrary({
    openStore: async () => opened,
    openThemeStore: async () => themes,
    storage,
    now: () => 90 * 24 * 60 * 60 * 1000,
  });
  expect(result).toEqual({ ...opened, ...themes, migrationProblem: null });
  expect(requests).toEqual([]);
  expect(storage.getItem(LEGACY_DRAFT_KEY)).toBe(chartFixture('legacy').body);
});
