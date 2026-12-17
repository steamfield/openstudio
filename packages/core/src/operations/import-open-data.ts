/** Imports an accepted OpenData plan as one edit, including provenance and source credit. */
import { isSafeLink } from '@opendata-ai/openchart-core';
import type { ImportedData } from '../document';
import { tableProject } from '../new-chart';
import { type ReplacedSource, replacedSource, type StudioProject } from '../project';
import { checkDataOrigin } from '../project-format/data-origin';
import type { DataOrigin } from '../project-format/types';
import type { ReplacementChoices } from '../replace-source';
import type { ReplacementInput } from '../replacement-review';
import { tableOf } from '../spec-kind';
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
      const replacement = replacedData(project, imported, mapping, choices);
      const next = replacement.project;
      const accepted = {
        ...next,
        dataOrigin: origin,
        spec: { ...next.spec, chrome: { ...next.spec.chrome, source: credit } },
      };
      return replacement.notice === undefined
        ? accepted
        : { project: accepted, notice: replacement.notice };
    },
  });
}

/**
 * The project with `imported` as its data. A project with data columns replaces them through
 * {@link replacedSource}; a pending table, which has none, takes every imported column through
 * {@link importedTable}.
 * @throws OperationRefusedError when a pending table receives replacement choices.
 * @throws ProjectFormatError and TypeError as {@link replacedSource} does.
 */
export function replacedData(
  project: StudioProject,
  imported: ImportedData,
  mapping: Record<string, string>,
  choices: ReplacementChoices = {},
): ReplacedSource {
  const hasColumns = project.source.some((row) =>
    Object.keys(row).some(
      (key) => key !== project.sourceKey && project.sourceFields?.[key]?.role !== 'identity',
    ),
  );
  if (hasColumns || !tableOf(project.spec))
    return replacedSource(project, imported, mapping, choices);
  if (choices.keepExtra?.length || choices.renameMapped?.length)
    throw new OperationRefusedError(
      'A first import uses every heading. Remove the replacement choices.',
    );
  return { project: importedTable(project, imported) };
}

/** A pending table takes the imported data while keeping the author's content and layout. */
function importedTable(project: StudioProject, imported: ImportedData): StudioProject {
  const table = tableProject(imported);
  return {
    ...project,
    source: table.source,
    sourceKey: table.sourceKey,
    sourceFields: table.sourceFields,
    sourceColumns: table.sourceColumns,
    columns: table.columns,
    recipe: table.recipe,
    sourceReading: table.sourceReading,
    spec: {
      ...project.spec,
      type: 'table',
      data: table.spec.data,
      fields: table.spec.fields,
      columns: table.sourceColumns ?? [],
      rowKey: imported.key,
    },
  };
}
