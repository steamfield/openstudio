/**
 * A demo's Undo button, named the way the editor's is: "Undo: " and the last
 * step's operation label, or "Nothing to undo yet" before the first change.
 */

/** The text and accessible name for `label`, the step Undo would take back. */
export function undoText(label: string | null): string {
  return label === null ? 'Nothing to undo yet' : `Undo: ${label}`;
}

/** The button; disabled while there is nothing to undo, or before the island hydrates. */
export function UndoButton({
  label,
  disabled,
  onUndo,
}: {
  label: string | null;
  /** True before hydration, when the button can't act yet. */
  disabled: boolean;
  onUndo: () => void;
}) {
  return (
    <button
      type="button"
      className="demo-undo"
      disabled={disabled || label === null}
      onClick={onUndo}
    >
      {undoText(label)}
    </button>
  );
}
