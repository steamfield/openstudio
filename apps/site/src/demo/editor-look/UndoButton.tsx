/** Imitates apps/web/src/editor/HistoryButtons.tsx. */
/**
 * A demo's Undo button, named the way the editor's is: "Undo: " and the last
 * step's operation label, or "Nothing to undo yet" before the first change.
 * The hero desk, the agents demo, refine and annotate all word it this way.
 */
import type { Ref } from 'react';
import './editor-look.css';

/** The Undo line before the first change. */
export const NOTHING_TO_UNDO = 'Nothing to undo yet';

/** The text and accessible name for `label`, the step Undo would take back, or none. */
export function undoText(label: string | null): string {
  return label === null ? NOTHING_TO_UNDO : `Undo: ${label}`;
}

export type UndoButtonProps = {
  /** The step Undo would take back, or null when there is none. */
  label: string | null;
  /** Reserves the resting label's wrapped height on stacked demos during playback. */
  restingLabel?: string | null;
  /** True when the button can't act: nothing to undo, or before the island hydrates. */
  disabled: boolean;
  onUndo: () => void;
  /** The island's own class; `demo-undo` by default. */
  className?: string;
  ref?: Ref<HTMLButtonElement>;
};

/** The button. */
export function UndoButton({
  label,
  restingLabel,
  disabled,
  onUndo,
  className,
  ref,
}: UndoButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      className={className ?? 'demo-undo'}
      disabled={disabled}
      aria-label={restingLabel === undefined ? undefined : undoText(label)}
      data-resting-label={restingLabel === undefined ? undefined : undoText(restingLabel)}
      onClick={onUndo}
    >
      {restingLabel === undefined ? undoText(label) : <span>{undoText(label)}</span>}
    </button>
  );
}
