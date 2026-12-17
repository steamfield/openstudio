/** The first navigation to a dataset draft. Later visits must use the scoped Resume offer. */
import type { SessionOwner } from './pending-owner';
import type { FindDataRequest } from './request';

let opening: {
  chartId: string;
  request: FindDataRequest;
  owner: SessionOwner | null;
  clear(): void;
} | null = null;

/**
 * Call immediately after navigating. Keep the question off the history entry, since Back can
 * revisit it after Discard or sign-out, even if the first editor never finished opening.
 */
export function stageOpeningSearch(
  chartId: string,
  request: FindDataRequest,
  owner: SessionOwner | null,
): void {
  opening?.clear();
  const target = location.href;
  function leave(event: HashChangeEvent) {
    if (event.newURL !== target) clear();
  }
  function clear() {
    window.removeEventListener('hashchange', leave);
    window.removeEventListener('pagehide', clear);
    opening = null;
  }
  opening = { chartId, request, owner, clear };
  window.addEventListener('hashchange', leave);
  window.addEventListener('pagehide', clear);
}

/** Takes the one-shot request as the editor opens its chart, before the first paint. */
export function takeOpeningSearch(chartId: string): FindDataRequest | null {
  if (!opening || opening.chartId !== chartId) return null;
  const { request, owner, clear } = opening;
  clear();
  return owner && !owner.current() ? null : request;
}
