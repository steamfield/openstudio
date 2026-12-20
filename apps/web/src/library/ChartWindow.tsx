/** Window the result by whole rows, retaining overscan for keyboard navigation. */
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import type { LibraryMatch } from './query';

interface WindowProps {
  rows: readonly LibraryMatch[];
  grid: boolean;
  resetKey: string;
  renderRow: (row: LibraryMatch, index: number) => ReactNode;
}

const OVERSCAN = 5;
const GRID_GUTTER = 20;
const MIN_TILE = 225;

/** A scrollport with the full height of the results, including unmounted rows. */
export function ChartWindow({ rows, grid, renderRow, resetKey }: WindowProps) {
  const scroll = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ width: 0, height: 0, top: 0 });
  useLayoutEffect(() => {
    const element = scroll.current;
    if (!element) return;
    function measure() {
      if (!element) return;
      setView({ width: element.clientWidth, height: element.clientHeight, top: element.scrollTop });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener('scroll', measure);
    measure();
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', measure);
    };
  }, []);
  const previous = useRef(resetKey);
  useLayoutEffect(() => {
    if (previous.current !== resetKey) scroll.current?.scrollTo(0, 0);
    previous.current = resetKey;
  }, [resetKey]);
  const columns = grid
    ? Math.max(1, Math.min(5, Math.floor((view.width + GRID_GUTTER) / (MIN_TILE + GRID_GUTTER))))
    : 1;
  const tileWidth = (view.width - (columns - 1) * GRID_GUTTER) / columns;
  // Leave the preview its full 8:5 aspect above the title, metadata and actions.
  const rowHeight = grid ? Math.ceil((tileWidth * 5) / 8) + 112 : 56;
  const count = Math.ceil(rows.length / columns);
  const visible = Math.ceil(view.height / rowHeight) + 1;
  const top = Math.max(0, Math.min(count - visible, Math.floor(view.top / rowHeight)));
  const first = Math.max(0, top - OVERSCAN);
  const after = Math.min(count, top + visible + OVERSCAN);
  return (
    <div className="min-h-40 flex-1 overflow-y-auto" ref={scroll}>
      <ul
        aria-label="Charts"
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`,
          columnGap: grid ? GRID_GUTTER : 0,
          gridAutoRows: rowHeight,
          paddingTop: first * rowHeight,
          paddingBottom: (count - after) * rowHeight,
        }}
      >
        {rows
          .slice(first * columns, after * columns)
          .map((row, i) => renderRow(row, i + first * columns))}
      </ul>
    </div>
  );
}
