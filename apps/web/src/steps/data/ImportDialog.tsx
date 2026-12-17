/**
 * The import dialog: collects pasted or chosen text, the import mode and, when
 * replacing rows, which new column feeds each existing field. The editor's
 * `importDocument` command parses and applies it; this file only gathers input.
 * A chosen workbook skips the text: after "Which sheet?" when it has several,
 * the sheet goes to the editor's `importTable` command. When replacing, the sheet's table is
 * held first so its columns can be matched to the existing fields; a caption names it, and typing,
 * switching the action, "Clear" or closing the dialog drops it.
 * A successful import clears what was gathered, so the next open starts empty;
 * a failed one keeps it beside the reason.
 */

import { type ImportedData, importDelimited } from '@openstudio/core/document';
import { ImportRefusedError, ProjectFormatError, type Result } from '@openstudio/core/errors';
import { tableFromCells } from '@openstudio/core/import/table';
import { isJsonDocument } from '@openstudio/core/new-chart';
import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import { replacementTargets } from '@openstudio/core/replace-source';
import { type JSX, useMemo, useState } from 'react';
import { useChartStore } from '../../app/StoreProvider';
import { readDataFile, XLSX_MEDIA_TYPE } from '../../charts/read-data-file';
import { storeWords } from '../../charts/store-words';
import type { WorkbookSheet } from '../../charts/xlsx';
import type { ImportOptions } from '../../editor/commands/commands';
import { useEditor } from '../../editor/EditorProvider';
import { useSheetChoice } from '../../shared/SheetPicker';
import { Button, Dialog, Dropzone, Notice, Select, type SelectOption, TextArea } from '../../ui';
import { type HeldSheet, HeldSheetCaption, heldSheetLabel } from './HeldSheet';
import { ReplacementColumns } from './ReplacementColumns';

type ImportMode = ImportOptions['mode'];

const ACCEPTED_FILE_TYPES = [
  '.csv',
  '.tsv',
  '.xlsx',
  '.json',
  'text/csv',
  'text/tab-separated-values',
  XLSX_MEDIA_TYPE,
  'application/json',
] as const;
const FORMATS_CAPTION = 'CSV, TSV, XLSX or JSON data, up to 5 MB and 20,000 rows.';
const PASTE_PLACEHOLDER = 'country,value\nJapan,84.7\nBrazil,75.8';
const TOO_LARGE_MESSAGE =
  'Choose a project smaller than 20 MB. CSV and plain JSON imports are limited to 5 MB.';
const IMPORT_FAILED_MESSAGE = 'The import could not be completed. Reload the page and try again.';
const UNREADABLE_MESSAGE = 'The file could not be read. Try choosing it again.';

const MODE_OPTIONS: readonly SelectOption<ImportMode>[] = [
  { value: 'new', label: 'Start a new chart' },
  { value: 'replace', label: 'Replace data · keep this design' },
];

/** Parses delimited text for the replacement preview; JSON and unparseable text have none. */
function previewDelimited(text: string): ImportedData | null {
  if (isJsonDocument(text)) return null;
  try {
    return importDelimited(text);
  } catch {
    return null;
  }
}

/** Whether `error` refuses the author's file or data, with a message written to be shown. */
function isRefusal(error: unknown): error is Error {
  return error instanceof ImportRefusedError || error instanceof ProjectFormatError;
}

/**
 * Dialog "Start with your data", open while the editor's dialog is `import`. When it opens with
 * an `importDraft` (a paste on the Data step), the draft fills "Or paste data" and the action is
 * "Replace data · keep this design".
 */
export function ImportDialog(): JSX.Element {
  const { location } = useChartStore();
  const { state, dispatch, importDocument, importTable } = useEditor();
  const { chooseSheet, sheetPicker } = useSheetChoice();
  const [text, setText] = useState('');
  const [mode, setMode] = useState<ImportMode>('new');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [fileError, setFileError] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setImporting] = useState(false);
  const [adoptedDraft, setAdoptedDraft] = useState<string | null>(null);
  const [held, setHeld] = useState<HeldSheet | null>(null);
  const parsedPreview = useMemo(() => previewDelimited(text), [text]);
  const replacementSource = held?.table ?? parsedPreview;
  const targets = useMemo(() => {
    if (mode !== 'replace' || !replacementSource) return [];
    const { paired, repairs } = replacementTargets(
      state.history.present,
      replacementSource,
      mapping,
    );
    return [...paired, ...repairs];
  }, [mode, state.history.present, replacementSource, mapping]);

  // Adjusting state during render, so the draft is in place on the dialog's first frame.
  if (state.importDraft !== adoptedDraft) {
    setAdoptedDraft(state.importDraft);
    if (state.importDraft !== null) {
      setText(state.importDraft);
      setMode('replace');
      setMapping({});
      setHeld(null);
      setFileError('');
      setImportError(null);
    }
  }

  function changeText(next: string) {
    setText(next);
    setHeld(null);
  }

  function changeMode(next: ImportMode) {
    setMode(next);
    setHeld(null);
  }

  async function readFile(file: File) {
    if (isImporting) return;
    if (file.size > MAX_PROJECT_BYTES) {
      setFileError(TOO_LARGE_MESSAGE);
      return;
    }
    try {
      const contents = await readDataFile(file);
      setFileError('');
      if (contents.kind === 'text') changeText(contents.text);
      else await importChosenSheet(file.name, contents.sheets);
    } catch (error) {
      if (isRefusal(error)) {
        setFileError(error.message);
        return;
      }
      console.error('Could not read the selected import file.', error);
      setFileError(UNREADABLE_MESSAGE);
    }
  }

  /** Asks which sheet when there are several, then imports it; a dismissal imports nothing. */
  async function importChosenSheet(fileName: string, sheets: readonly WorkbookSheet[]) {
    const sheet = await chooseSheet(sheets);
    if (!sheet) return;
    const table = tableFromCells(sheet.cells);
    if (mode === 'replace') {
      setText('');
      setHeld({ table, label: heldSheetLabel(fileName, sheet.name, sheets.length) });
    } else await runImport(() => importTable(table, { mode, mapping }));
  }

  function reset() {
    setText('');
    setMode('new');
    setHeld(null);
    setMapping({});
    setFileError('');
  }

  /** Runs an import command, clearing the dialog on success and showing why on failure. */
  async function runImport(importing: () => Promise<Result>) {
    setImporting(true);
    setImportError(null);
    try {
      const result = await importing();
      if (result.ok) reset();
      else setImportError(result.message);
    } catch (error) {
      if (isRefusal(error)) {
        setImportError(error.message);
        return;
      }
      console.error('Import failed.', error);
      setImportError(IMPORT_FAILED_MESSAGE);
    } finally {
      setImporting(false);
    }
  }

  function submit() {
    if (held) return runImport(() => importTable(held.table, { mode, mapping }));
    return runImport(() => importDocument(text, { mode, mapping }));
  }

  return (
    <Dialog
      title="Start with your data"
      isOpen={state.dialog === 'import'}
      onOpenChange={(isOpen) => {
        if (isOpen || isImporting) return;
        setHeld(null);
        dispatch({ type: 'dialogClosed' });
      }}
      actions={
        <Button
          variant="primary"
          isDisabled={(!text.trim() && !held) || isImporting}
          onPress={submit}
        >
          Preview your data
        </Button>
      }
    >
      <p>
        Paste CSV, TSV, an OpenChart spec, or a saved Studio project. JSON opens a new chart. CSV
        and TSV can replace data in the current design. {storeWords(location).dataPrivacy}
      </p>
      <fieldset className="grid gap-3" disabled={isImporting}>
        <Dropzone
          title="Drop a file here"
          chooseLabel="Choose a local file"
          accept={ACCEPTED_FILE_TYPES}
          onFile={readFile}
          error={fileError || undefined}
        >
          <p className="type-caption text-muted">{FORMATS_CAPTION}</p>
        </Dropzone>
        <TextArea
          label="Or paste data"
          rows={12}
          isMono
          value={text}
          onChange={changeText}
          placeholder={PASTE_PLACEHOLDER}
        />
        {held && <HeldSheetCaption held={held} onClear={() => setHeld(null)} />}
        <Select label="Import action" options={MODE_OPTIONS} value={mode} onChange={changeMode} />
        {mode === 'replace' && replacementSource && (
          <ReplacementColumns
            fields={targets}
            columns={Object.keys(replacementSource.fields)}
            mapping={mapping}
            onMappingChange={setMapping}
          />
        )}
      </fieldset>
      {importError && <Notice tone="danger" title={importError} />}
      {sheetPicker}
    </Dialog>
  );
}
