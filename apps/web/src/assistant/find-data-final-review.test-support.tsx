/** Shared helpers for the find-data final review browser tests: the network stub and the token colour lookup. */

import { RESULT } from '../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../test/opendata';

export function network() {
  return stubOpenData({
    '/v1/discover/batch': () => discoverResponse([FAIR_MARKET_RENTS]),
    '/v1/query': () => Response.json({ ...RESULT, row_count: RESULT.rowCount }),
  });
}

export function tokenColor(token: string) {
  const sample = document.createElement('span');
  sample.style.color = `var(${token})`;
  document.body.append(sample);
  const color = getComputedStyle(sample).color;
  sample.remove();
  return color;
}
