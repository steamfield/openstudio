/** The first navigation to a dataset draft. Later visits must use the scoped Resume offer. */
import type { SessionOwner } from './pending-owner';
import type { FindDataRequest } from './request';

/** A choice made on the find screen, kept off the URL and history. */
export type OpeningChoice = FindDataRequest | { paste: string } | { message: string };

/** A draft may already have rows by the time the editor opens. */
export const ALREADY_FILLED = 'This chart already has data.';

/** A refreshed credential cannot claim the previous session’s question. */
export const SESSION_CHANGED = 'Your session changed. Reload the page and try again.';

/** Only the creator can attach a search to an attributed draft. */
export const ANOTHER_MEMBER = 'This draft belongs to another member.';

let opening: {
  chartId: string;
  request: OpeningChoice;
  owner: SessionOwner | null;
  clear(): void;
} | null = null;

/**
 * Call immediately after navigating. Keep the question off the history entry, since Back can
 * revisit it after Discard or sign-out, even if the first editor never finished opening.
 */
export function stageOpeningSearch(
  chartId: string,
  request: OpeningChoice,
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
export function takeOpeningSearch(chartId: string): OpeningChoice | null {
  if (!opening || opening.chartId !== chartId) return null;
  const { request, owner, clear } = opening;
  clear();
  return owner && !owner.current() ? null : request;
}
