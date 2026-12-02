/** Imports an accepted OpenData plan as one edit, including provenance and source credit. */
import type { ImportedData } from '../document';
import { tableProject } from '../new-chart';
import { replacedSource, type StudioProject } from '../project';
import { checkDataOrigin } from '../project-format/data-origin';
import type { DataOrigin } from '../project-format/types';
import { callInput, defineOperation, readObject, readString } from './define';
import { OperationInputError } from './types';

export interface ImportOpenDataInput {
  imported: ImportedData;
  mapping: Record<string, string>;
  origin: DataOrigin;
  credit: { text: string; href: string };
}

function checkOrigin(value: unknown): asserts value is DataOrigin {
  checkDataOrigin(value);
}

/** Reuses data.replaceData's private parser without a circular import between operation modules. */
export function defineImportOpenData(
  readReplacement: (input: unknown) => Pick<ImportOpenDataInput, 'imported' | 'mapping'>,
) {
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
    return { ...replacement, origin, credit: { text, href } };
  }

  return defineOperation({
    name: 'data.importOpenData',
    callInput: callInput<ImportOpenDataInput>(),
    parse,
    label: () => 'Use OpenData data',
    run: (project, { imported, mapping, origin, credit }) => {
      const hasColumns = project.source.some((row) =>
        Object.keys(row).some(
          (key) => key !== project.sourceKey && project.sourceFields?.[key]?.role !== 'identity',
        ),
      );
      const replacement = hasColumns
        ? replacedSource(project, imported, mapping)
        : { project: importedTable(project, imported) };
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
