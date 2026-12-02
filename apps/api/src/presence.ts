import type { ChartEvent } from '@openstudio/library/events';

export interface Presence {
  report(tab: string, chart: string | null, visible: boolean): void;
  openChart(): string | null;
  requestOpen(id: string): boolean;
  events(listener: (event: Extract<ChartEvent, { type: 'open' }>) => void): () => void;
}

/** Phase 5 contract; presence tracking and open requests are not active yet. */
export function createPresence(_now: () => number): Presence {
  return {
    report(_tab, _chart, _visible) {},
    openChart: () => null,
    requestOpen: (_id) => false,
    events: (_listener) => () => {},
  };
}
