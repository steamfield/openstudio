/** Shared helpers for the find-data session browser tests: the query network stub, the plan-ready wait and the ending response builder. */

import { expect } from 'vitest';
import { proposedData, RESULT, type renderFindDataSession } from '../test/find-data';
import { stubOpenData } from '../test/opendata';

export function queryNetwork() {
  return stubOpenData({
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}

export async function planReady(studio: Awaited<ReturnType<typeof renderFindDataSession>>) {
  await expect
    .poll(() => studio.read().session.view().findData?.proposal?.proposal)
    .toEqual(proposedData().proposal);
  await expect.poll(() => studio.read().session.view().findData?.running).toBe(false);
}
