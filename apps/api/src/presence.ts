import type { ChartEvent } from '@openstudio/library/events';

export interface Presence {
  report(tab: string, chart: string | null, visible: boolean): void;
  openChart(): string | null;
  requestOpen(id: string): boolean;
  events(listener: (event: Extract<ChartEvent, { type: 'open' }>) => void): () => void;
}

/** Visible tabs are eligible until 60 seconds after their last report. */
export function createPresence(now: () => number): Presence {
  const tabs = new Map<string, { chart: string | null; visible: boolean; reportedAt: number }>();
  const listeners = new Set<(event: Extract<ChartEvent, { type: 'open' }>) => void>();

  function visibleTab(): string | null {
    const time = now();
    let selected: string | null = null;
    let latest = -Infinity;
    for (const [tab, report] of tabs) {
      if (time - report.reportedAt >= 60_000) {
        tabs.delete(tab);
        continue;
      }
      if (report.visible && report.reportedAt >= latest) {
        selected = tab;
        latest = report.reportedAt;
      }
    }
    return selected;
  }

  return {
    report(tab, chart, visible) {
      visibleTab();
      // Reinsert so equal clock readings still prefer the latest report.
      tabs.delete(tab);
      tabs.set(tab, { chart, visible, reportedAt: now() });
    },
    openChart() {
      const tab = visibleTab();
      return tab === null ? null : (tabs.get(tab)?.chart ?? null);
    },
    requestOpen(id) {
      const tab = visibleTab();
      if (tab === null) return false;
      for (const listener of listeners) listener({ type: 'open', id, tab });
      return true;
    },
    events(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
