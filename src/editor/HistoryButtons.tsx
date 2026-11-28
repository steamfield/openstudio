/** Undo and Redo controls shared by the canvas and Data toolbars. */

import { type JSX, useId } from 'react';
import { Button, Tooltip } from '../ui';
import { useEditor } from './EditorProvider';

interface HistoryButtonProps {
  name: 'Undo' | 'Redo';
  label: string | null;
  onPress: () => void;
}

function HistoryButton({ name, label, onPress }: HistoryButtonProps): JSX.Element {
  const descriptionId = useId();
  const tooltip =
    label === null
      ? `Nothing to ${name.toLowerCase()}`
      : `${name}: ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
  return (
    <>
      <span id={descriptionId} className="sr-only">
        {label ?? tooltip}
      </span>
      <Tooltip content={tooltip}>
        <Button
          variant="ghost"
          icon={name === 'Undo' ? 'undo' : 'redo'}
          aria-label={name}
          aria-describedby={descriptionId}
          isDisabled={label === null}
          onPress={onPress}
        />
      </Tooltip>
    </>
  );
}

/** The editor's Undo and Redo icon buttons with the labels of their next steps. */
export function HistoryButtons(): JSX.Element {
  const { undo, redo, undoLabel, redoLabel } = useEditor();
  return (
    <>
      <HistoryButton name="Undo" label={undoLabel} onPress={undo} />
      <HistoryButton name="Redo" label={redoLabel} onPress={redo} />
    </>
  );
}
