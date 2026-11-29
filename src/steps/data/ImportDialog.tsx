/**
 * The import dialog: collects pasted or chosen text, the import mode and, when
 * replacing rows, which new column feeds each existing field. The editor's
 * `importDocument` command parses and applies it; this file only gathers input.
 * A chosen workbook skips the text: after "Which sheet?" when it has several,
 * the sheet goes straight to the editor's `importTable` command.
 * A successful import clears what was gathered, so the next open starts empty;
 * a failed one keeps it beside the reason.
 */

import { type JSX, useMemo, useState } from 'react';
import { readDataFile, XLSX_MEDIA_TYPE } from '../../charts/read-data-file';
import type { WorkbookSheet } from '../../charts/xlsx';
import { type ImportedData, importDelimited } from '../../core/document';
import { ImportRefusedError, ProjectFormatError, type Result } from '../../core/errors';
import { tableFromCells } from '../../core/import/table';
import { isJsonDocument } from '../../core/new-chart';
import { MAX_PROJECT_BYTES, type StudioProject } from '../../core/project';
import type { ImportOptions } from '../../editor/commands/commands';
import { useEditor } from '../../editor/EditorProvider';
import { useSheetChoice } from '../../shared/SheetPicker';
import { Button, Dialog, Dropzone, Notice, Select, type SelectOption, TextArea } from '../../ui';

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

/** The document's fields a replacement has to supply, without the row identity. */
function replaceableFields(project: StudioProject): string[] {
  return [...new Set(project.source.flatMap(Object.keys))].filter(
    (field) => project.sourceFields?.[field]?.role !== 'identity',
  );
}

/** Props for {@link ReplacementColumns}. */
interface ReplacementColumnsProps {
  /** The existing fields that need a replacement column. */
  fields: string[];
  /** The columns the pasted text offers. */
  columns: string[];
  /** The author's choices so far, existing field to replacement column. */
  mapping: Record<string, string>;
  /** Called with the mapping after one field's choice changes. */
  onMappingChange: (mapping: Record<string, string>) => void;
}

/** One Select per existing field, defaulting to the imported column with the same name. */
function ReplacementColumns({
  fields,
  columns,
  mapping,
  onMappingChange,
}: ReplacementColumnsProps): JSX.Element {
  const options = columns.map((column) => ({ value: column, label: column }));
  return (
    <fieldset className="grid gap-2">
      <legend className="type-label-strong text-ink">Match replacement columns</legend>
      <p className="type-body ">
        Existing field names and preparation are retained. New observations receive new row
        identities.
      </p>
      {fields.map((field) => (
        <Select
          key={field}
          label={field}
          options={options}
          value={mapping[field] ?? (columns.includes(field) ? field : null)}
          placeholder="Choose replacement column"
          onChange={(column) => onMappingChange({ ...mapping, [field]: column })}
        />
      ))}
    </fieldset>
  );
}

/**
 * Dialog "Start with your data", open while the editor's dialog is `import`. When it opens with
 * an `importDraft` (a paste on the Data step), the draft fills "Or paste data" and the action is
 * "Replace data · keep this design".
 */
export function ImportDialog(): JSX.Element {
  const { state, dispatch, importDocument, importTable } = useEditor();
  const { chooseSheet, sheetPicker } = useSheetChoice();
  const [text, setText] = useState('');
  const [mode, setMode] = useState<ImportMode>('new');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [fileError, setFileError] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setImporting] = useState(false);
  const [adoptedDraft, setAdoptedDraft] = useState<string | null>(null);
  const parsedPreview = useMemo(() => previewDelimited(text), [text]);

  // Adjusting state during render, so the draft is in place on the dialog's first frame.
  if (state.importDraft !== adoptedDraft) {
    setAdoptedDraft(state.importDraft);
    if (state.importDraft !== null) {
      setText(state.importDraft);
      setMode('replace');
      setMapping({});
      setFileError('');
      setImportError(null);
    }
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
      if (contents.kind === 'text') setText(contents.text);
      else await importChosenSheet(contents.sheets);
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
  async function importChosenSheet(sheets: readonly WorkbookSheet[]) {
    const sheet = await chooseSheet(sheets);
    if (sheet) await runImport(() => importTable(tableFromCells(sheet.cells), { mode, mapping }));
  }

  function reset() {
    setText('');
    setMode('new');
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
    return runImport(() => importDocument(text, { mode, mapping }));
  }

  return (
    <Dialog
      title="Start with your data"
      isOpen={state.dialog === 'import'}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isImporting) dispatch({ type: 'dialogClosed' });
      }}
      actions={
        <Button variant="primary" isDisabled={!text.trim() || isImporting} onPress={submit}>
          Preview your data
        </Button>
      }
    >
      <p>
        Paste CSV, TSV, an OpenChart spec, or a saved Studio project. JSON opens a new chart. CSV
        and TSV can replace data in the current design. Your data stays in this browser.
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
          onChange={setText}
          placeholder={PASTE_PLACEHOLDER}
        />
        <Select label="Import action" options={MODE_OPTIONS} value={mode} onChange={setMode} />
        {mode === 'replace' && parsedPreview && (
          <ReplacementColumns
            fields={replaceableFields(state.history.present)}
            columns={Object.keys(parsedPreview.fields)}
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
