/** Shared helpers for the outside-change browser tests: agent write batches, title and undo lookups and the presence reports. */

import { expect } from 'vitest';
import { parseAppRoute } from '../app/routes';
import type { renderStudio } from '../test/studio';

export type Studio = Awaited<ReturnType<typeof renderStudio>>;

export function chartId() {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart');
  return route.id;
}

export async function change(studio: Studio, operations: object[]) {
  if (!studio.local) throw new Error('Expected local server');
  const result = await studio.local.mcp('change_chart', {
    id: chartId(),
    operations,
    image: false,
  });
  expect(result).toMatchObject({ result: { resultType: 'complete' } });
}

export const titleChange = (text: string) => ({ name: 'text.set', input: { key: 'title', text } });

export function title(studio: Studio, text: string) {
  return studio.getByRole('button', { name: `${text}, document menu`, exact: true });
}

export function currentId() {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart');
  return route.id;
}
