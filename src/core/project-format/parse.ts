/**
 * Reading a project envelope of any version into version 2: validates the
 * envelope, dispatches on `version`, and keeps reserved and unknown fields.
 */

import { type ValidationResult, validateSpec } from '@opendata-ai/openchart-engine';
import { CHART_TYPE_LABELS } from '../chart-type';
import { MAX_IMPORT_ROWS } from '../document';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import type { RecipeStep } from '../recipe/types';
import { isSupported, type SupportedSpec } from '../spec-kind';
import { readAnnotationLists, withAnnotationIds } from './annotation-ids';
import { checkProjectExtensions, isPlainObject, isPlainObjectList, isStringList } from './fields';
import { migrateV1 } from './migrate-v1';
import { newProject } from './new-project';
import type { StudioProjectV2 } from './types';
import { validateProjectSpec } from './validate-spec';
import { NewerProjectError } from './version';

function isRecipeStep(value: unknown): value is RecipeStep {
  if (
    !isPlainObject(value) ||
    typeof value.id !== 'string' ||
    (value.owner !== 'data' && value.owner !== 'columns')
  )
    return false;

  if (value.kind === 'filter')
    return (
      value.match === 'all' &&
      isPlainObjectList(value.conditions) &&
      value.conditions.every(
        (condition) =>
          typeof condition.column === 'string' &&
          condition.op === 'equals' &&
          typeof condition.value === 'string',
      )
    );

  return (
    value.kind === 'summarize' &&
    isStringList(value.groupby) &&
    value.groupby.length > 0 &&
    typeof value.field === 'string' &&
    typeof value.op === 'string' &&
    ['sum', 'mean', 'min', 'max', 'count'].includes(value.op)
  );
}

function checkRecipe(recipe: unknown): void {
  if (!isPlainObjectList(recipe) || !recipe.every(isRecipeStep))
    throw new ProjectFormatError(`The project's "recipe" field must be a list of recipe steps.`);
  if (recipe.filter((step) => step.kind === 'summarize').length > 1)
    throw new ProjectFormatError('A recipe can have only one summarize step.');
}

function checkedSpec(validation: ValidationResult): SupportedSpec {
  const { valid, normalized, errors } = validation;
  if (!valid || !normalized || !isSupported(normalized))
    throw new ProjectFormatError(
      errors.map((error) => error.message).join('\n') ||
        'Choose a valid chart, map, or table document.',
    );
  if (!isPlainObjectList(normalized.data))
    throw new ProjectFormatError('The visualization rows are invalid.');
  if (normalized.data.length > MAX_IMPORT_ROWS)
    throw new ImportRefusedError('Studio accepts up to 20,000 rows.');
  return normalized;
}

/**
 * Checks every source row and its metadata before a project can be opened.
 * @throws {ProjectFormatError} When the source rows, identity field or metadata are invalid.
 */
export function checkSource(
  project: Partial<Record<'source' | 'sourceKey' | 'sourceColumns' | 'sourceFields', unknown>>,
): void {
  const { source, sourceKey, sourceColumns, sourceFields } = project;
  if (!isPlainObjectList(source) || source.length > MAX_IMPORT_ROWS)
    throw new ProjectFormatError('The project source data is invalid.');
  if (sourceKey !== undefined && typeof sourceKey !== 'string')
    throw new ProjectFormatError('The source identity field is invalid.');
  if (
    (sourceColumns !== undefined && !Array.isArray(sourceColumns)) ||
    !validateSpec({
      type: 'table',
      // A points-only map can have no source rows. Still check its field metadata.
      data: source.length ? source : [{}],
      columns: sourceColumns ?? [],
      fields: sourceFields,
    }).valid
  )
    throw new ProjectFormatError('The project field metadata is invalid.');
}

function checkV2Fields(
  project: Record<string, unknown>,
): asserts project is Record<string, unknown> & Omit<StudioProjectV2, 'format' | 'version'> {
  const { writtenBy, chartType, recipe } = project;
  if (typeof writtenBy !== 'string')
    throw new ProjectFormatError(`The project's "writtenBy" field must be text.`);
  if (typeof chartType !== 'string' || !Object.hasOwn(CHART_TYPE_LABELS, chartType))
    throw new ProjectFormatError(
      `The project's "chartType" field must name a supported chart type.`,
    );
  checkRecipe(recipe);
  checkProjectExtensions(project);
  readAnnotationLists(checkedSpec(validateSpec(project.spec)));
  checkSource(project);
}

function wrapPlainSpec(value: unknown): StudioProjectV2 {
  return newProject(checkedSpec(validateProjectSpec(value)));
}

function describeVersion(version: unknown): string {
  if (version === undefined) return 'none';
  if (typeof version === 'string') return JSON.stringify(version);
  if (version !== null && typeof version === 'object')
    return Array.isArray(version) ? 'an array' : 'an object';
  return String(version);
}

function readEnvelope(value: unknown): StudioProjectV2 {
  if (!isPlainObject(value) || value.format !== 'openchart-studio') return wrapPlainSpec(value);

  const { version, writtenBy } = value;
  if (version === 1) return migrateV1(value);
  if (version === 2) {
    checkV2Fields(value);
    return { ...value, format: 'openchart-studio', version };
  }
  if (typeof version === 'number' && Number.isInteger(version) && version > 2)
    throw new NewerProjectError(typeof writtenBy === 'string' ? writtenBy : undefined);
  throw new ProjectFormatError(
    `This Studio project version is not supported: ${describeVersion(version)}.`,
  );
}

/**
 * The version 2 project `value` holds: a version 2 envelope as it is (unknown
 * top-level keys and reserved fields kept verbatim), a version 1 envelope
 * migrated, or a plain OpenChart spec wrapped as a new project with a derived
 * `chartType`. Whatever the version, every annotation in the base chart and
 * its breakpoint overrides comes back with a usable id.
 * @throws {NewerProjectError} When `version` is an integer above 2.
 * @throws {ProjectUpgradeError} When a version 1 envelope fails to migrate.
 * @throws {ProjectFormatError} When the version, spec, or a project field is invalid.
 */
export function parseEnvelope(value: unknown): StudioProjectV2 {
  const project = readEnvelope(value);
  const spec = withAnnotationIds(project.spec);
  return spec === project.spec ? project : { ...project, spec };
}
