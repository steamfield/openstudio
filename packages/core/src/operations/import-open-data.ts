/** Imports an accepted OpenData plan as one edit, including provenance and source credit. */
import { isSafeLink, type TableSpec } from '@opendata-ai/openchart-core';
import type { ImportedData } from '../document';
import { tableProject } from '../new-chart';
import { numericSeriesYear } from '../opendata/import-line';
import { isPendingData } from '../pending-data';
import { type ReplacedSource, replacedSource, type StudioProject } from '../project';
import { checkDataOrigin } from '../project-format/data-origin';
import type { DataOrigin } from '../project-format/types';
import type { ReplacementChoices } from '../replace-source';
import type { ReplacementInput } from '../replacement-review';
import { tableOf } from '../spec-kind';
import { withStartingLayout } from '../table/starting-layout';
import { callInput, defineOperation, readObject, readString } from './define';
import { OperationInputError, OperationRefusedError } from './types';

export interface ImportOpenDataInput extends ReplacementInput {
  origin: DataOrigin;
  credit: { text: string; href: string };
}

function checkOrigin(value: unknown): asserts value is DataOrigin {
  checkDataOrigin(value);
}

/** Reuses data.replaceData's private parser without a circular import between operation modules. */
export function defineImportOpenData(readReplacement: (input: unknown) => ReplacementInput) {
  function parse(input: unknown): ImportOpenDataInput {
    const replacement = readReplacement(input);
    const { origin } = readObject(input, []);
    checkOrigin(origin);
    const text = readString(input, ['credit', 'text']);
    const href = readString(input, ['credit', 'href']);
    for (const [name, value] of [
      ['text', text],
      ['href', href],
    ]) {
      if (!value.trim()) throw new OperationInputError(`“credit.${name}” must be non-empty text.`);
    }
    let validHref = false;
    try {
      const { protocol } = new URL(href);
      validHref = (protocol === 'http:' || protocol === 'https:') && isSafeLink(href);
    } catch {
      // An invalid URL is reported as an operation input refusal below.
    }
    if (!validHref)
      throw new OperationInputError(
        '“credit.href” must be a link that starts with http:// or https://.',
      );
    return { ...replacement, origin, credit: { text, href } };
  }

  return defineOperation({
    name: 'data.importOpenData',
    callInput: callInput<ImportOpenDataInput>(),
    parse,
    label: () => 'Use OpenData data',
    run: (project, { imported, mapping, origin, credit, ...choices }) => {
      // Replacements already re-read each mapped field in the chart's saved format.
      const incoming = isPendingData(project) ? readYears(imported) : imported;
      const replacement = replacedData(project, incoming, mapping, choices);
      const next = replacement.project;
      const accepted = {
        ...next,
        dataOrigin:
          credit.href === origin.url ? origin : { ...origin, originalCredit: credit.text },
        spec: { ...next.spec, chrome: { ...next.spec.chrome, source: credit } },
      };
      return replacement.notice === undefined
        ? accepted
        : { project: accepted, notice: replacement.notice };
    },
  });
}

function readYears(imported: ImportedData): ImportedData {
  const columns = Object.entries(imported.fields).map(([field, type]) => ({ field, type }));
  const year = numericSeriesYear(columns, imported.rows);
  if (!year) return imported;
  return {
    ...imported,
    fields: { ...imported.fields, [year]: 'date' },
    columns: {
      ...imported.columns,
      [year]: { ...imported.columns?.[year], format: { type: 'date', date: 'YYYY' } },
    },
    rows: imported.rows.map((row) =>
      row[year] == null ? row : { ...row, [year]: String(row[year]) },
    ),
  };
}

/**
 * Replaces the data and discards the old query. A project with data columns replaces them through
 * {@link replacedSource}; a pending table, which has none, takes every imported column through
 * {@link importedTable}.
 * @throws OperationRefusedError when a pending table receives replacement choices.
 * @throws ProjectFormatError and TypeError as {@link replacedSource} does.
 */
export function replacedData(
  { dataOrigin: _origin, ...project }: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
  choices: ReplacementChoices = {},
): ReplacedSource {
  const pending = isPendingData(project) ? tableOf(project.spec) : undefined;
  if (!pending) return replacedSource(project, imported, mapping, choices);
  if (choices.keepExtra?.length || choices.renameMapped?.length)
    throw new OperationRefusedError(
      'A first import uses every heading. Remove the replacement choices.',
    );
  return { project: importedTable(project, pending, imported) };
}

/**
 * A pending table takes the imported data while keeping the author's content. Its `priority`
 * layout is the placeholder's own, so the data picks the layout again; one the author chose stays.
 */
function importedTable(
  project: StudioProject,
  pending: TableSpec,
  imported: ImportedData,
): StudioProject {
  const table = tableProject(imported);
  const spec: TableSpec = {
    ...pending,
    data: table.spec.data,
    fields: table.spec.fields,
    columns: table.sourceColumns ?? [],
    rowKey: imported.key,
  };
  return {
    ...project,
    source: table.source,
    sourceKey: table.sourceKey,
    sourceFields: table.sourceFields,
    sourceColumns: table.sourceColumns,
    columns: table.columns,
    recipe: table.recipe,
    sourceReading: table.sourceReading,
    spec: spec.mobileLayout === 'priority' ? withStartingLayout(spec) : spec,
  };
}
