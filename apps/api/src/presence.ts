/** Tracks active editor tabs and routes open requests within a member's tabs. */

import type { ChartEvent } from '@openstudio/library/events';

/** Presence reports and open requests shared by HTTP routes and MCP tools; null member lookups consider every tab. */
export interface Presence {
  report(member: string | null, tab: string, chart: string | null, visible: boolean): void;
  openChart(member: string | null): string | null;
  requestOpen(member: string | null, id: string): boolean;
  /** Open requests for tabs that belong to `member` (null for local mode's tabs); a tab id never reaches another member's stream. */
  events(
    member: string | null,
    listener: (event: Extract<ChartEvent, { type: 'open' }>) => void,
  ): () => void;
}

/** Visible tabs are eligible until 60 seconds after their last report. */
export function createPresence(now: () => number): Presence {
  const tabs = new Map<
    string,
    {
      member: string | null;
      tab: string;
      chart: string | null;
      visible: boolean;
      reportedAt: number;
      activeAt: number;
    }
  >();
  const listeners = new Set<{
    member: string | null;
    listener: (event: Extract<ChartEvent, { type: 'open' }>) => void;
  }>();

  function visibleTab(member: string | null) {
    const time = now();
    let selected = null;
    let latest = -Infinity;
    for (const [key, report] of tabs) {
      if (time - report.reportedAt >= 60_000) {
        tabs.delete(key);
        continue;
      }
      if (
        (member === null || report.member === member) &&
        report.visible &&
        report.activeAt >= latest
      ) {
        selected = report;
        latest = report.activeAt;
      }
    }
    return selected;
  }

  return {
    report(member, tab, chart, visible) {
      visibleTab(null);
      const key = JSON.stringify([member, tab]);
      const previous = tabs.get(key);
      const reportedAt = now();
      const activated = !previous || (visible && !previous.visible) || previous.chart !== chart;
      // Reinsert only on activity so tied clocks prefer the latest activation, not heartbeat.
      if (activated) tabs.delete(key);
      tabs.set(key, {
        member,
        tab,
        chart,
        visible,
        reportedAt,
        activeAt: activated ? reportedAt : previous.activeAt,
      });
    },
    openChart(member) {
      return visibleTab(member)?.chart ?? null;
    },
    requestOpen(member, id) {
      const report = visibleTab(member);
      if (report === null) return false;
      for (const entry of listeners)
        if (entry.member === report.member) entry.listener({ type: 'open', id, tab: report.tab });
      return true;
    },
    events(member, listener) {
      const entry = { member, listener };
      listeners.add(entry);
      return () => listeners.delete(entry);
    },
  };
}
