import type { JSX } from 'react';
import { Button, Notice } from '../../ui';
import { useEditor } from '../EditorProvider';

/** "Undo last change", with the reason beside it when there is nothing to undo. */
function UndoAction(): JSX.Element {
  const { undo, canUndo } = useEditor();
  return (
    <>
      <Button onPress={undo} isDisabled={!canUndo}>
        Undo last change
      </Button>
      {!canUndo && (
        <p className="type-caption self-center text-muted">
          There is no earlier change in this session to undo.
        </p>
      )}
    </>
  );
}

/** The render failure notice on the paper. */
export function RenderErrorNotice(): JSX.Element {
  return (
    <div className="p-6">
      <Notice tone="danger" title="The chart could not be drawn" actions={<UndoAction />}>
        <p>The chart engine stopped after your last change. Your data is unchanged.</p>
      </Notice>
    </div>
  );
}
