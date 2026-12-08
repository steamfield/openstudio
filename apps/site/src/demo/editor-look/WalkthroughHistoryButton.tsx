/** Mirrors apps/web/src/editor/HistoryButtons.tsx: name Undo, description from core. */
import { useId } from 'react';

export function WalkthroughHistoryButton({
  undo,
  onUndo,
}: {
  undo: string | null;
  onUndo: () => void;
}) {
  const description = useId();
  return (
    <>
      <span id={description} className="sr-only">
        {undo ?? 'Nothing to undo'}
      </span>
      <button
        type="button"
        aria-label="Undo"
        aria-describedby={description}
        title={undo ? `Undo: ${undo.charAt(0).toLowerCase()}${undo.slice(1)}` : 'Nothing to undo'}
        className="walkthrough-history-button"
        disabled={undo === null}
        onClick={onUndo}
      >
        <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">
          <path d="M224,128a96,96,0,0,1-94.71,96H128A95.38,95.38,0,0,1,62.1,197.8a8,8,0,0,1,11-11.63A80,80,0,1,0,71.43,71.39L44.59,96H72a8,8,0,0,1,0,16H24a8,8,0,0,1-8-8V56a8,8,0,0,1,16,0V85.8L60.25,60A96,96,0,0,1,224,128Z" />
        </svg>
      </button>
    </>
  );
}
