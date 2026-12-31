/**
 * A paste, delimited file or workbook sheet is read once. A replacement runs on the
 * current project for review, then the command applies the same table and choices.
 * JSON always starts a new chart. Failed new-chart imports keep their input for retry.
 */

import { type ImportedData, importDelimited } from '@openstudio/core/document';
import { ImportRefusedError, ProjectFormatError, type Result } from '@openstudio/core/errors';
import { HeadingError, type HeadingRepair } from '@openstudio/core/import/headings';
import { tableFromCells } from '@openstudio/core/import/table';
import { isJsonDocument } from '@openstudio/core/new-chart';
import { chartSnapshot } from '@openstudio/core/opendata/chart-result';
import { MAX_PROJECT_BYTES } from '@openstudio/core/project';
import { type JSX, useMemo, useRef, useState } from 'react';
import { useChartStore } from '../../app/StoreProvider';
import { readDataFile, XLSX_MEDIA_TYPE } from '../../charts/read-data-file';
import { storeWords } from '../../charts/store-words';
import type { ImportOptions } from '../../editor/commands/commands';
import { useEditor } from '../../editor/EditorProvider';
import { useSheetChoice } from '../../shared/SheetPicker';
import { useSnapshotReview } from '../../shared/SnapshotReview';
import { Button, Dialog, Dropzone, Notice, Select, type SelectOption, TextArea } from '../../ui';
import { type HeldSheet, HeldSheetCaption, heldSheetLabel } from './HeldSheet';
import { useReplacement } from './ReplacementColumns';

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
const CHANGED_PROJECT = 'The chart changed. Review the replacement again.';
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

/** A malformed table is a refusal in the preview, with no commit available. */
function previewDelimited(text: string): Result<ImportedData> {
  try {
    return { ok: true, value: importDelimited(text) };
  } catch (error) {
    if (isRefusal(error)) return { ok: false, message: error.message, cause: error };
    console.error('Could not read the pasted data.', error);
    return { ok: false, message: IMPORT_FAILED_MESSAGE };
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
  const { state, dispatch, commandDeps, importDocument, importTable } = useEditor();
  const { review, dialog } = useSnapshotReview();
  const { chooseSheet, sheetPicker } = useSheetChoice();
  const [text, setText] = useState('');
  const [mode, setMode] = useState<ImportMode>('replace');
  const [discard, setDiscard] = useState(false);
  const fileRead = useRef(0);
  const [repair, setRepair] = useState<HeadingError>();
  const [fileError, setFileError] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setImporting] = useState(false);
  const [adoptedDraft, setAdoptedDraft] = useState<string | null>(null);
  const [held, setHeld] = useState<HeldSheet | null>(null);
  const project = state.history.present;
  const json = useMemo(() => isJsonDocument(text), [text]);
  const replacing = mode === 'replace' && !json;
  const parsed = useMemo(
    () => (replacing && !held && text.trim() ? previewDelimited(text) : null),
    [replacing, held, text],
  );
  const imported = held?.table ?? (parsed?.ok ? parsed.value : undefined);
  const replacement = useReplacement(project, imported, Boolean(held || text.trim()));
  const candidate = imported ? project : undefined;
  const [reviewed, setReviewed] = useState(candidate);
  if (reviewed !== candidate) {
    if (reviewed && candidate) setImportError(CHANGED_PROJECT);
    setReviewed(candidate);
  }
  const headings =
    parsed && !parsed.ok && parsed.cause instanceof HeadingError ? parsed.cause : repair;
  const error = parsed && !parsed.ok ? parsed.message : (replacement?.error ?? importError);

  // Adjusting state during render, so the draft is in place on the dialog's first frame.
  if (state.importDraft !== adoptedDraft) {
    setAdoptedDraft(state.importDraft);
    if (state.importDraft !== null) {
      setText(state.importDraft);
      setRepair(undefined);
      setMode('replace');
      setHeld(null);
      setFileError('');
      setImportError(null);
    }
  }

  function changeText(next: string) {
    fileRead.current += 1;
    setText(next);
    setRepair(undefined);
    setHeld(null);
    setFileError('');
    setImportError(null);
  }

  function changeMode(next: ImportMode) {
    changeText(text);
    setMode(next);
  }

  async function readFile(file: File) {
    if (isImporting) return;
    // A failed or slow file read must never leave the last table available to submit.
    changeText('');
    const request = fileRead.current;
    if (file.size > MAX_PROJECT_BYTES) {
      setFileError(TOO_LARGE_MESSAGE);
      return;
    }
    try {
      const contents = await readDataFile(file);
      if (request !== fileRead.current) return;
      if (contents.kind === 'text') {
        changeText(contents.text);
        return;
      }
      const sheet = await chooseSheet(contents.sheets);
      if (!sheet || request !== fileRead.current) return;
      const table = tableFromCells(sheet.cells);
      if (mode === 'replace') {
        setHeld({ table, label: heldSheetLabel(file.name, sheet.name, contents.sheets.length) });
      } else await runImport(() => importTable(table, { mode, mapping: {} }));
    } catch (error) {
      if (request !== fileRead.current) return;
      if (isRefusal(error)) {
        if (error instanceof HeadingError) setRepair(error);
        setFileError(error.message);
        return;
      }
      console.error('Could not read the selected import file.', error);
      setFileError(UNREADABLE_MESSAGE);
    }
  }

  function reset() {
    changeText('');
    setMode('replace');
  }

  /** Runs an import command, clearing the dialog on success and showing why on failure. */
  async function runImport(importing: () => Promise<Result | null>) {
    setImporting(true);
    setImportError(null);
    try {
      const result = await importing();
      if (!result) return;
      if (result.ok) reset();
      else {
        if (result.cause instanceof HeadingError) setRepair(result.cause);
        setImportError(result.message);
      }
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

  function repairHeadings(issue: HeadingRepair) {
    return runImport(async () => {
      const table = tableFromCells(issue.cells);
      if (!replacing) return importTable(table, { mode: 'new', mapping: {} });
      changeText(text);
      setHeld({ table, label: issue.label });
      return null;
    });
  }

  function submit() {
    if (!replacing)
      return runImport(async () => {
        const snapshot = json && chartSnapshot(text);
        if (snapshot && !(await review(snapshot))) return null;
        return importDocument(text, { mode: 'new', mapping: {} });
      });
    if (!replacement?.ready) return;
    if (commandDeps.getState().history.present !== project) {
      setImportError(CHANGED_PROJECT);
      return;
    }
    const { imported: table, ...choices } = replacement.input;
    return runImport(() => importTable(table, { mode: 'replace', ...choices }));
  }

  function close() {
    if (isImporting) return;
    setDiscard(false);
    if (replacing || !text.trim()) reset();
    else fileRead.current += 1;
    dispatch({ type: 'dialogClosed' });
  }

  const showReview = Boolean(replacement);
  return (
    <Dialog
      title="Start with your data"
      wide={showReview}
      alignTop={showReview}
      isOpen={state.dialog === 'import'}
      onOpenChange={(isOpen) => {
        if (isOpen || isImporting) return;
        if (replacing && text.trim()) setDiscard(true);
        else close();
      }}
      actions={
        <>
          {replacing && (
            <Button isDisabled={isImporting} onPress={close}>
              Cancel
            </Button>
          )}
          <Button
            variant="primary"
            isDisabled={isImporting || (replacing ? !replacement?.ready : !text.trim())}
            onPress={submit}
          >
            {replacing ? 'Replace data' : 'Create new chart'}
          </Button>
        </>
      }
    >
      <div
        className={
          showReview
            ? 'grid min-w-0 items-start gap-4 wrap-anywhere lg:grid-cols-3'
            : 'grid min-w-0 gap-3 wrap-anywhere'
        }
      >
        <fieldset className="grid min-w-0 gap-3" disabled={isImporting}>
          <p>
            Paste CSV, TSV, an OpenData chart, an OpenChart spec or a Studio project. CSV and TSV
            can replace data in the current design. {storeWords(location).dataPrivacy}
          </p>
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
            rows={showReview ? 6 : 12}
            isMono
            value={text}
            onChange={changeText}
            placeholder={PASTE_PLACEHOLDER}
          />
          {headings?.repairs.map((issue) => (
            <Button
              key={issue.label}
              isDisabled={isImporting}
              onPress={() => repairHeadings(issue)}
            >
              {issue.label}
            </Button>
          ))}
          {held && <HeldSheetCaption held={held} onClear={() => changeText('')} />}
          {json ? (
            <p className="type-body-strong">This JSON opens as a separate chart.</p>
          ) : (
            <Select
              label="Import action"
              options={MODE_OPTIONS}
              value={mode}
              onChange={changeMode}
            />
          )}
        </fieldset>
        {replacement?.controls}
        {(error || replacement) && (
          <div className="grid min-w-0 gap-2">
            {importError === CHANGED_PROJECT && <Notice tone="warning" title={CHANGED_PROJECT} />}
            {replacement?.effects}
            {error && error !== CHANGED_PROJECT && <Notice tone="danger" title={error} />}
          </div>
        )}
      </div>
      <Dialog
        title="Discard pasted data?"
        isOpen={discard}
        onOpenChange={setDiscard}
        actions={
          <>
            <Button onPress={close}>Discard data</Button>
            <Button variant="primary" onPress={() => setDiscard(false)}>
              Keep editing
            </Button>
          </>
        }
      >
        Closing this window will clear the pasted table.
      </Dialog>
      {sheetPicker}
      {dialog}
    </Dialog>
  );
}
