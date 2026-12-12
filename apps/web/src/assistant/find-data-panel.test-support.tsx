/** Shared helpers for the find-data panel browser tests: the OpenData network stub and the token colour lookup. */

import { RESULT } from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';

export function openDataNetwork() {
  return stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}

/** Resolves a design token to a browser colour without depending on the button's classes. */
export function tokenColor(token: string) {
  const sample = document.createElement('span');
  sample.style.color = `var(${token})`;
  document.body.append(sample);
  const color = getComputedStyle(sample).color;
  sample.remove();
  return color;
}
