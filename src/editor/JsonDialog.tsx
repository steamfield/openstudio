/** Edits and downloads a chart's portable JSON spec. */

import { type JSX, useState } from 'react';
import { Button, Dialog, Notice, TextArea } from '../ui';
import { useEditor } from './EditorProvider';
import { messageOf } from './errors';

/**
 * The JSON dialog: the current spec as editable JSON, which can be downloaded
 * or applied to the document. A successful apply closes the dialog through the
 * `applyJson` command; a failed one shows its reason and keeps the dialog open
 * with the text as typed.
 */

const JSON_ROWS = 20;

/** The open dialog's body and actions. It mounts on open, so its text starts from the current spec. */
function JsonEditor(): JSX.Element {
  const { spec, state, dispatch, applyJson, saveFile } = useEditor();
  const [json, setJson] = useState(() => JSON.stringify(spec, null, 2));
  const [error, setError] = useState('');
  const [creationFailed, setCreationFailed] = useState(false);
  const message =
    error || (creationFailed && state.notice?.tone === 'danger' ? state.notice.message : '');
  const close = () => dispatch({ type: 'dialogClosed' });
  const apply = async () => {
    setError('');
    setCreationFailed(false);
    try {
      if ((await applyJson(json)) === false) setCreationFailed(true);
    } catch (reason) {
      setError(messageOf(reason));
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
      {message && <Notice tone="danger" title={message} />}
    </Dialog>
  );
}

/** Dialog "Portable JSON document", open while the editor's dialog is `json`. */
export function JsonDialog(): JSX.Element {
  const { state } = useEditor();
  return <>{state.dialog === 'json' && <JsonEditor />}</>;
}
