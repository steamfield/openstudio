/** Shared helpers for the Find public data search browser tests: the discover stub, search and result queries. */

import { expect } from 'vitest';
import {
  CONSUMER_PRICE_INDEX,
  FAIR_MARKET_RENTS,
  MEDIAN_HOUSEHOLD_INCOME,
  type OpenDataResponder,
  STATE_UNEMPLOYMENT,
  stubOpenData,
} from '../test/opendata';
import type { renderStudio } from '../test/studio';

export type Studio = Awaited<ReturnType<typeof renderStudio>>;

export const DISCOVER = '/v1/discover/batch';

export const SEARCH_BOX = { name: 'Search public data', exact: true } as const;

export const TABLE = 'country\tvalue\nJapan\t84.7\nBrazil\t75.8';

/** Fakes OpenData with one answer for every search. */
export function answerSearches(responder: OpenDataResponder) {
  return stubOpenData({ [DISCOVER]: responder });
}

/** Types `text` into the search field and presses Search. */
export async function search(studio: Studio, text: string) {
  await studio.getByRole('textbox', SEARCH_BOX).fill(text);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
}

export function results(studio: Studio) {
  return studio.getByRole('listbox', { name: 'Search results', exact: true });
}

/** The names of the rows shown, in order. */
export async function datasetNames(studio: Studio): Promise<string[]> {
  await expect.element(results(studio).getByRole('option').first()).toBeVisible();
  return results(studio)
    .getByRole('option')
    .elements()
    .map(
      (option) =>
        [FAIR_MARKET_RENTS, CONSUMER_PRICE_INDEX, MEDIAN_HOUSEHOLD_INCOME, STATE_UNEMPLOYMENT].find(
          (dataset) => option.textContent?.startsWith(dataset.name),
        )?.name ?? '',
    );
}

export const BUILD = { name: 'Use this dataset', exact: true } as const;

export function answerBatchSearches(responder: OpenDataResponder) {
  return stubOpenData({ '/v1/discover/batch': responder });
}

/** The short live line that announces how the latest search went. */
export function searchStatus(studio: Studio) {
  return studio.getByRole('status', { name: 'Search status', exact: true });
}

export function datasetRow(studio: Studio, index: number) {
  return studio
    .getByRole('listbox', { name: 'Search results', exact: true })
    .getByRole('option')
    .nth(index);
}
