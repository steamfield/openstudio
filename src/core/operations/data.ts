/** Operations that edit source rows, Data preparation, or the JSON design. */

import { validateSpec } from '@opendata-ai/openchart-engine';
import { coerceField, type FieldType, type ImportedData, MAX_IMPORT_ROWS } from '../document';
import {
  type Preparation,
  prepareProject,
  replaceSource,
  type StudioProject,
  updateSpec,
} from '../project';
import { isPlainObject, isPlainObjectList, isStringList } from '../project-format/fields';
import { dataStepsView, withDataSteps } from '../recipe/data-steps';
import type { RecipeStep } from '../recipe/types';
import { isSupported, type SupportedSpec } from '../spec-kind';
import { defineOperation, readOneOf, readString } from './define';
import {
  type AnyOperationDef,
  type OperationContext,
  OperationInputError,
  OperationRefusedError,
} from './types';

const FIELD_TYPES = ['text', 'number', 'date'] as const;
const SUMMARY_OPS = ['sum', 'mean', 'min', 'max', 'count'] as const;
const DOCUMENT_AREA = 'document';
const PREPARED_ROWS_MESSAGE =
  'This JSON changes prepared rows. Choose Import data, then Start a new document, to replace the source. Appearance-only edits preserve your source and preparation.';

function readObject(input: unknown, field = 'input'): Record<string, unknown> {
  if (!isPlainObject(input)) throw new OperationInputError(`“${field}” must be an object.`);
  return input;
}

function readRows(value: unknown, field: string) {
  if (!isPlainObjectList(value))
    throw new OperationInputError(`“${field}” must be a list of row objects.`);
  if (value.length > MAX_IMPORT_ROWS)
    throw new OperationInputError(
      `“${field}” exceeds the limit. Studio accepts up to 20,000 rows.`,
    );
  return value;
}

function readSourceFields(input: unknown): StudioProject['sourceFields'] {
  if (input === undefined) return undefined;
  const fields = readObject(input, 'sourceFields');
  const { normalized, errors } = validateSpec({ type: 'table', data: [{}], columns: [], fields });
  if (normalized && 'type' in normalized && normalized.type === 'table') return normalized.fields;
  throw new OperationInputError(
    `“sourceFields” contains invalid metadata. ${errors.map(({ message }) => message).join(' ')}`,
  );
}

function readSourceEdit(input: unknown) {
  const { source, sourceFields } = readObject(input);
  return { source: readRows(source, 'source'), sourceFields: readSourceFields(sourceFields) };
}

function readReplacement(input: unknown) {
  const { imported, mapping } = readObject(input);
  const source = readObject(imported, 'imported');
  const types = readObject(source.fields, 'imported.fields');
  const requested = readObject(mapping, 'mapping');
  const replacement: ImportedData = {
    rows: readRows(source.rows, 'imported.rows'),
    key: readString(source, 'key'),
    fields: Object.fromEntries(
      Object.keys(types).map((key) => [key, readOneOf(types, key, FIELD_TYPES)]),
    ),
  };
  return {
    imported: replacement,
    mapping: Object.fromEntries(
      Object.keys(requested).map((column) => [column, readString(requested, column)]),
    ),
  };
}

function readSummary(input: unknown, inputField = 'input'): NonNullable<Preparation['summary']> {
  const { groupby } = readObject(input, inputField);
  if (!isStringList(groupby))
    throw new OperationInputError('“groupby” must be a list of column names.');
  return {
    groupby,
    field: readString(input, 'field'),
    op: readOneOf(input, 'op', SUMMARY_OPS),
  };
}

function readFilter(input: unknown, columnField: 'column' | 'field') {
  return { field: readString(input, columnField), value: readString(input, 'value') };
}

function readPreparation(input: unknown): Preparation {
  const { filter, summary } = readObject(input);
  return {
    filter: filter === undefined ? undefined : readFilter(readObject(filter, 'filter'), 'field'),
    summary: summary === undefined ? undefined : readSummary(summary, 'summary'),
  };
}

function readSpec(input: unknown): SupportedSpec {
  const spec = readObject(readObject(input).spec, 'spec');
  readRows(spec.data, 'spec.data');
  const { normalized, errors } = validateSpec(spec);
  if (normalized && isSupported(normalized)) return normalized;
  const reason =
    errors.map(({ message }) => message).join('\n') || 'Choose a chart, map, or table.';
  throw new OperationInputError(`“spec” is invalid. ${reason}`);
}

/**
 * Replays the recipe after editing the source.
 * @throws {OperationRefusedError} When the edited source would fail project validation.
 * @throws {Error} When the recipe or chart no longer fits the source.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
function editSource(
  project: StudioProject,
  { source, sourceFields }: ReturnType<typeof readSourceEdit>,
): StudioProject {
  const checked = validateSpec({
    type: 'table',
    data: source.length ? source : [{}],
    fields: sourceFields,
    columns: project.sourceColumns ?? [],
  });
  if (!checked.valid)
    throw new OperationRefusedError(checked.errors.map(({ message }) => message).join('\n'));
  return prepareProject({ ...project, source, sourceFields }, project.recipe);
}

/**
 * Changes the explicit column type and converts its cells.
 * @throws {OperationRefusedError} When the column is missing or is an identity field.
 * @throws {Error} When a cell cannot be converted or the recipe or chart no longer fits.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
function setColumnType(
  project: StudioProject,
  { column, type }: { column: string; type: FieldType },
): StudioProject {
  const { source, sourceFields } = project;
  if (
    sourceFields?.[column]?.role === 'identity' ||
    !source.some((row) => Object.hasOwn(row, column))
  ) {
    throw new OperationRefusedError(`“${column}” is not an editable source column.`);
  }
  return editSource(project, {
    source: source.map((row) => ({ ...row, [column]: coerceField(row[column], type) })),
    sourceFields: { ...sourceFields, [column]: { ...sourceFields?.[column], type } },
  });
}

/**
 * Updates Data's recipe steps in place and prepares the resulting rows.
 * @throws {Error} When the new recipe cannot be prepared, or id allocation fails.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
function prepareData(project: StudioProject, draft: Preparation, context: OperationContext) {
  const recipe = withDataSteps(project.recipe, draft, () => context.newId());
  if (
    recipe.length === project.recipe.length &&
    recipe.every((step, i) => step === project.recipe[i])
  )
    return project;
  return prepareProject(project, recipe);
}

/**
 * Removes the editable Data step of the given kind, retaining the other steps.
 * @throws {Error} When the remaining recipe no longer fits the visualization.
 * @throws {TypeError} When values cannot be converted to text or serialized.
 */
function clearDataStep(project: StudioProject, kind: RecipeStep['kind']): StudioProject {
  const index = project.recipe.findIndex(
    (step) =>
      step.owner === 'data' &&
      step.kind === kind &&
      (step.kind !== 'filter' || step.conditions.length === 1),
  );
  if (index < 0) return project;
  return prepareProject(
    project,
    project.recipe.filter((_, i) => i !== index),
  );
}

function filterLabel(filter?: Preparation['filter']): string {
  return filter ? `Filter to ${filter.field} ${filter.value || '(missing)'}` : 'Remove the filter';
}

function summaryLabel(summary?: Preparation['summary']): string {
  if (!summary) return 'Remove the summary';
  const { groupby, field, op } = summary;
  const measure = op === 'count' ? 'count of rows' : `${op} of ${field}`;
  return `Summarize: ${measure} by ${groupby.join(', ')}`;
}

function preparationLabel({ filter, summary }: Preparation, project: StudioProject): string {
  const current = dataStepsView(project.recipe);
  const filterChanged =
    current.filter?.field !== filter?.field || current.filter?.value !== filter?.value;
  const summaryChanged =
    current.summary?.op !== summary?.op ||
    current.summary?.field !== summary?.field ||
    JSON.stringify(current.summary?.groupby) !== JSON.stringify(summary?.groupby);
  if (filterChanged === summaryChanged) return 'Apply preparation';
  return filterChanged ? filterLabel(filter) : summaryLabel(summary);
}

/** Every operation in this area, in the order the registry lists them. */
export const dataOperations: readonly AnyOperationDef[] = [
  defineOperation({
    name: 'data.editSource',
    parse: readSourceEdit,
    label: () => 'Edit the data',
    run: editSource,
  }),
  defineOperation({
    name: 'data.setColumnType',
    parse: (input) => ({
      column: readString(input, 'column'),
      type: readOneOf(input, 'type', FIELD_TYPES),
    }),
    label: ({ column, type }) => `Read ${column} as ${type}`,
    run: setColumnType,
  }),
  defineOperation({
    name: 'data.setFilter',
    parse: (input) => readFilter(input, 'column'),
    label: filterLabel,
    run: (project, filter, context) =>
      prepareData(project, { ...dataStepsView(project.recipe), filter }, context),
  }),
  defineOperation({
    name: 'data.clearFilter',
    parse: readObject,
    label: () => filterLabel(),
    run: (project) => clearDataStep(project, 'filter'),
  }),
  defineOperation({
    name: 'data.setSummary',
    parse: readSummary,
    label: summaryLabel,
    run: (project, summary, context) =>
      prepareData(project, { ...dataStepsView(project.recipe), summary }, context),
  }),
  defineOperation({
    name: 'data.clearSummary',
    parse: readObject,
    label: () => summaryLabel(),
    run: (project) => clearDataStep(project, 'summarize'),
  }),
  defineOperation({
    name: 'data.setPreparation',
    parse: readPreparation,
    label: preparationLabel,
    run: prepareData,
  }),
  defineOperation({
    name: 'data.replaceData',
    parse: readReplacement,
    label: () => 'Replace data',
    run: (project, { imported, mapping }) => replaceSource(project, imported, mapping),
  }),
  defineOperation({
    name: `${DOCUMENT_AREA}.replaceSpec`,
    parse: readSpec,
    label: () => 'Edit the JSON',
    run(project, spec) {
      if (JSON.stringify(spec.data) !== JSON.stringify(project.spec.data))
        throw new OperationRefusedError(PREPARED_ROWS_MESSAGE);
      return updateSpec(project, spec);
    },
  }),
];
