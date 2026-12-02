import { type KeyboardEvent, type PointerEvent, useRef } from 'react';
import { classes } from './classes';

/**
 * Splitter: a vertical `separator` on a panel's desk-facing edge that resizes the
 * panel by pointer drag or keyboard (DESIGN.md, Splitter). It draws over the
 * panel's own 1px rule with an 8px hit area.
 */

/** Props for {@link Splitter}. */
export interface SplitterProps {
  /** The accessible name, such as "Resize assistant". */
  label: string;
  /** The panel's width in pixels. */
  value: number;
  min: number;
  max: number;
  /** Which way a rightward drag moves the width: 1 for a left-docked panel, -1 for a right one. */
  direction: 1 | -1;
  /** Which edge of its grid cell the splitter sits on: the panel's desk-facing edge. */
  edge: 'left' | 'right';
  /** A 1-based grid column and row, shared with the panel it resizes. */
  column: number;
  row: number;
  /** Fires on every step of a drag or key press, with a width inside the limits. */
  onChange(width: number): void;
  /** Fires once a drag or key press settles, with the width to keep. */
  onCommit(width: number): void;
  /** Restores the panel's default width (double-click). */
  onReset(): void;
}

const STEP = 16;
const LARGE_STEP = 64;

/** A draggable, focusable edge that resizes a docked panel. */
export function Splitter({
  label,
  value,
  min,
  max,
  direction,
  edge,
  column,
  row,
  onChange,
  onCommit,
  onReset,
}: SplitterProps) {
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    width: number;
  } | null>(null);
  const clamp = (width: number) => Math.round(Math.max(min, Math.min(max, width)));

  const onPointerDown = (event: PointerEvent<HTMLHRElement>) => {
    // A second pointer neither restarts nor steals a drag already under way.
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: value,
      width: value,
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLHRElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const width = clamp(current.startWidth + (event.clientX - current.startX) * direction);
    if (width === current.width) return;
    current.width = width;
    onChange(width);
  };
  const endDrag = (event: PointerEvent<HTMLHRElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    drag.current = null;
    if (current.width !== current.startWidth) onCommit(current.width);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLHRElement>) => {
    const step = event.shiftKey ? LARGE_STEP : STEP;
    let width: number | undefined;
    if (event.key === 'ArrowLeft') width = value - step * direction;
    else if (event.key === 'ArrowRight') width = value + step * direction;
    else if (event.key === 'Home') width = min;
    else if (event.key === 'End') width = max;
    if (width === undefined) return;
    event.preventDefault();
    const next = clamp(width);
    if (next === value) return;
    onChange(next);
    onCommit(next);
  };

  return (
    <hr
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={onReset}
      style={{ gridColumn: column, gridRow: row }}
      className={classes(
        'relative z-10 h-auto w-2 cursor-col-resize touch-none self-stretch border-0 outline-none',
        'focus-visible:focus-ring-inset',
        edge === 'left' ? '-ml-1 justify-self-start' : '-mr-1 justify-self-end',
      )}
    />
  );
}
