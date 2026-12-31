/** Edits and downloads a chart's portable JSON spec. */

import { type JSX, useState } from 'react';
import { Button, Dialog, DialogPresence, Notice, TextArea } from '../ui';
import { useEditor } from './EditorProvider';

/**
 * The JSON dialog: the current spec as editable JSON, which can be downloaded
 * or applied to the document. A successful apply closes the dialog through the
 * `applyJson` command; a failed one shows its reason and keeps the dialog open
 * with the text as typed.
 */

const JSON_ROWS = 20;
const APPLY_FAILED_MESSAGE = 'The document could not be applied. Reload the page and try again.';

/** The open dialog's body and actions. It mounts on open, so its text starts from the current spec. */
function JsonEditor(): JSX.Element {
  const { spec, dispatch, applyJson, saveFile } = useEditor();
  const [json, setJson] = useState(() => JSON.stringify(spec, null, 2));
  const [error, setError] = useState('');
  const close = () => dispatch({ type: 'dialogClosed' });
  const apply = async () => {
    setError('');
    try {
      const from = location.hash;
      const result = await applyJson(json);
      if (result.ok && location.hash !== from)
        history.replaceState({ ...history.state, newFromJson: true }, '');
      if (!result.ok) setError(result.message);
    } catch (reason) {
      console.error('Applying the JSON document failed.', reason);
      setError(APPLY_FAILED_MESSAGE);
    }
  };

  return (
    <Dialog
      title="Portable JSON document"
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) close();
      }}
      actions={
        <>
          <Button onPress={() => saveFile(json, 'openchart.json', 'application/json')}>
            Download JSON
          </Button>
          <Button variant="primary" onPress={apply}>
            Apply document
          </Button>
        </>
      }
    >
      <p>This is the same VizSpec used by the library. Editing JSON is optional.</p>
      <TextArea label="JSON spec" value={json} onChange={setJson} rows={JSON_ROWS} isMono />
      {error && <Notice tone="danger" title={error} />}
    </Dialog>
  );
}

/** Dialog "Portable JSON document", open while the editor's dialog is `json`. */
export function JsonDialog(): JSX.Element {
  const { state } = useEditor();
  return <DialogPresence>{state.dialog === 'json' && <JsonEditor />}</DialogPresence>;
}
