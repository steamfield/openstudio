/** Selection belongs to the ordered query result, independent of which rows are on screen. */
import type { ChartMeta } from '@openstudio/library/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibraryMatch } from './query';

function editing(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches('input:not([type=checkbox]),textarea,select') ||
      target.closest('[role=dialog],[role=menu]'))
  );
}

/** Supports ranges and Select all across window boundaries. */
export function useChartSelection(matches: readonly LibraryMatch[]) {
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const selected = matches.flatMap(({ chart }) => (ids.has(chart.id) ? [chart] : []));
  const clear = useCallback(() => {
    setIds(new Set());
    anchor.current = null;
  }, []);
  const selectAll = useCallback(() => {
    setIds(new Set(matches.map(({ chart }) => chart.id)));
    anchor.current = null;
  }, [matches]);
  const toggle = (id: string, checked: boolean, shift: boolean) => {
    const next = new Set(ids);
    const start = shift ? matches.findIndex(({ chart }) => chart.id === anchor.current) : -1;
    const end = matches.findIndex(({ chart }) => chart.id === id);
    if (start < 0) anchor.current = id;
    for (const { chart } of start < 0
      ? matches.slice(end, end + 1)
      : matches.slice(Math.min(start, end), Math.max(start, end) + 1)) {
      if (checked) next.add(chart.id);
      else next.delete(chart.id);
    }
    setIds(next);
  };
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        editing(event.target) ||
        document.querySelector('[role=dialog],[role=menu]')
      )
        return;
      if (event.key === 'Escape' && selected.length) clear();
      if (matches.length && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        selectAll();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [clear, selectAll, selected.length, matches.length]);
  function dragRows(chart: ChartMeta) {
    return ids.has(chart.id) ? selected : [chart];
  }
  return { selected, ids, toggle, selectAll, clear, dragRows };
}
