/**
 * Reading a project envelope of any version into version 2: validates the
 * envelope, dispatches on `version`, and keeps reserved and unknown fields.
 */

import {
  type ValidationResult,
  validateSequence,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { deriveChartType } from '../chart-type';
import { MAX_IMPORT_ROWS } from '../document';
import { ImportRefusedError, ProjectFormatError } from '../errors';
import { checkGeography } from '../geography/reference';
import { readColorScaleInput } from '../operations/map-input';
import { OperationInputError } from '../operations/types';
import { STEP_KINDS } from '../recipe/kinds';
import { isStepKind } from '../recipe/kinds/types';
import { checkStepOrder } from '../recipe/order';
import type { RecipeStep } from '../recipe/types';
import { sequenceProblem } from '../sequence-problem';
import { type SupportedSpec, supportedSpec } from '../spec-kind';
import { readAnnotationLists, withAnnotationIds } from './annotation-ids';
import { checkColumnTotals } from './column-meta';
import { checkProjectExtensions, isPlainObject, isPlainObjectList } from './fields';
import { migrateV1 } from './migrate-v1';
import { newProject } from './new-project';
import { isRecipeStep } from './recipe-step';
import { checkRefineSettings } from './refine-settings';
import { LATEST_FORMAT_VERSION } from './saved-text';
import { checkSocialLayouts, checkSocialReferences } from './social-references';
import type { StudioProjectV2 } from './types';
import { readSavedSpec, validateProjectSpec } from './validate-spec';
import { APP_VERSION, isNewerVersion, NewerProjectError } from './version';

/** Whether every recipe entry is present and has a saved step's shape. */
function isRecipe(recipe: unknown): recipe is RecipeStep[] {
  return isPlainObjectList(recipe) && recipe.every(isRecipeStep);
}

const ENVELOPE_FIELDS = ['id', 'owner', 'kind'];

/** Whether a saved step carries a field its kind does not name. Never throws. */
function hasUnknownField(step: RecipeStep): boolean {
  const known = STEP_KINDS[step.kind].fieldNames;
  return Object.keys(step).some((key) => !ENVELOPE_FIELDS.includes(key) && !known.includes(key));
}

/** The saved kind as text, cut to 40 characters so a long value from a file stays readable. */
function quotedKind(kind: unknown): string {
  const text = String(kind);
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

/**
 * Checks saved step kinds before their fields and cross-step order.
 * @throws NewerProjectError when a newer writer saved a kind, or a derive transform, this build does not read.
 * @throws ProjectFormatError when a kind, step shape or step order is invalid.
 */
function checkRecipe(recipe: unknown, writtenBy: string): void {
  if (Array.isArray(recipe)) {
    for (const step of recipe) {
      if (!isPlainObject(step)) continue;
      if (isStepKind(step.kind)) {
        // A derive step holds an OpenChart transform, whose fields and ops grow between releases.
        if (
          step.kind === 'derive' &&
          isNewerVersion(writtenBy, APP_VERSION) &&
          !STEP_KINDS.derive.isFields(step)
        )
          throw new NewerProjectError(writtenBy);
        continue;
      }
      if (isNewerVersion(writtenBy, APP_VERSION)) throw new NewerProjectError(writtenBy);
      throw new ProjectFormatError(
        `The recipe has a step of unknown kind “${quotedKind(step.kind)}”.`,
      );
    }
  }
  if (!isRecipe(recipe))
    throw new ProjectFormatError(`The project's "recipe" field must be a list of recipe steps.`);
  // A newer writer's field on a known kind would be dropped silently; older builds ignore extras.
  if (isNewerVersion(writtenBy, APP_VERSION) && recipe.some(hasUnknownField))
    throw new NewerProjectError(writtenBy);
  checkStepOrder(recipe);
}

function checkedSpec(validation: ValidationResult): SupportedSpec {
  const spec = supportedSpec(validation);
  if (!spec)
    throw new ProjectFormatError(
      validation.errors.map((error) => error.message).join('\n') ||
        'Choose a valid chart, map, or table document.',
    );
  if (!isPlainObjectList(spec.data))
    throw new ProjectFormatError('The visualization rows are invalid.');
  if (spec.data.length > MAX_IMPORT_ROWS)
    throw new ImportRefusedError('Studio accepts up to 20,000 rows.');
  return spec;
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

/**
 * Checks a version 2 to 5 envelope's fields and returns its spec, repaired for this OpenChart
 * when it was saved for an earlier one (`readSavedSpec`).
 * @throws {ProjectFormatError} When a field, the sequence, the spec or the source is invalid.
 */
function checkV2Fields(
  project: Record<string, unknown>,
): Omit<StudioProjectV2, 'format' | 'version'> & Record<string, unknown> {
  const { writtenBy, recipe } = project;
  if (typeof writtenBy !== 'string')
    throw new ProjectFormatError(`The project's "writtenBy" field must be text.`);
  checkRecipe(recipe, writtenBy);
  checkProjectExtensions(project);
  if (project.refineSettings !== undefined) checkRefineSettings(project.refineSettings);
  if (project.tableSettings !== undefined) checkTableSettings(project.tableSettings);
  if (project.sequence !== undefined) {
    const checked = validateSequence(project.sequence);
    if (!checked.ok) throw new ProjectFormatError(sequenceProblem(checked.diagnostics[0]));
  }
  // Keep the Studio refusal for known formats. Newer versions may use different flags.
  checkColumnTotals(savedTableColumns(project.spec));
  if (Array.isArray(project.sourceColumns)) checkColumnTotals(project.sourceColumns);
  const spec = checkedSpec(readSavedSpec(project.spec, 'project'));
  readAnnotationLists(spec);
  checkSource(project);
  return {
    ...(project as Omit<StudioProjectV2, 'format' | 'version'>),
    spec,
  };
}

/** @throws {ProjectFormatError} When a saved axis title, place match or color scale is invalid. */
function checkTableSettings(settings: unknown): void {
  if (!isPlainObject(settings)) throw new ProjectFormatError('Expected table settings.');
  const { axisTitles, geography, color, chart, stack } = settings;
  if (chart !== undefined) {
    if (
      !isPlainObject(chart) ||
      'data' in chart ||
      'fields' in chart ||
      'type' in chart ||
      'geo' in chart ||
      !('mark' in chart)
    )
      throw new ProjectFormatError('Expected a saved chart design without rows.');
    // A saved design can outlive one of its columns. Validate the channels against their
    // own names here, then check them against the actual rows when returning to the chart.
    const channels = isPlainObject(chart.encoding) ? Object.values(chart.encoding).flat() : [];
    const row = Object.fromEntries(
      channels.flatMap((channel) =>
        isPlainObject(channel) && typeof channel.field === 'string' ? [[channel.field, null]] : [],
      ),
    );
    readAnnotationLists(checkedSpec(validateSpec({ ...chart, data: [row] })));
  }
  if (
    stack !== undefined &&
    (!chart ||
      !isPlainObject(stack) ||
      !isRecipeStep(stack) ||
      stack.kind !== 'stack' ||
      stack.owner !== 'columns')
  )
    throw new ProjectFormatError('Expected a saved Values assignment.');
  if (
    axisTitles !== undefined &&
    (!isPlainObject(axisTitles) ||
      Object.values(axisTitles).some((title) => typeof title !== 'string'))
  )
    throw new ProjectFormatError('Each saved axis title must be text.');
  if (geography !== undefined) checkGeography(geography);
  if (color === undefined) return;
  if (
    !isPlainObject(color) ||
    typeof color.field !== 'string' ||
    (color.scheme !== undefined && typeof color.scheme !== 'string')
  )
    throw new ProjectFormatError('Expected a map color column and an optional palette name.');
  if (color.scale === undefined) return;
  try {
    readColorScaleInput(color.scale);
  } catch (cause) {
    if (!(cause instanceof OperationInputError)) throw cause;
    throw new ProjectFormatError(cause.message, { cause });
  }
}

function wrapPlainSpec(value: unknown): StudioProjectV2 {
  checkColumnTotals(savedTableColumns(value));
  return newProject(checkedSpec(validateProjectSpec(value)));
}

/** A table's saved `columns`, when `spec` is a table with a column list. */
function savedTableColumns(spec: unknown): unknown[] | undefined {
  if (isPlainObject(spec) && spec.type === 'table' && Array.isArray(spec.columns))
    return spec.columns;
}

function describeVersion(version: unknown): string {
  if (version === undefined) return 'none';
  if (typeof version === 'string') return JSON.stringify(version);
  if (version !== null && typeof version === 'object')
    return Array.isArray(version) ? 'an array' : 'an object';
  return String(version);
}

/**
 * Refuses size layouts in an envelope older than version 5, which reserves the field.
 * @throws {ProjectFormatError} When `socialLayouts` is present.
 */
function refuseSocialLayouts(value: Record<string, unknown>, version: number): void {
  if (value.socialLayouts !== undefined)
    throw new ProjectFormatError(
      `Size layouts need project format version 5, but this project is saved as version ${version}.`,
    );
}

function readEnvelope(value: unknown): StudioProjectV2 {
  if (!isPlainObject(value) || value.format !== 'openchart-studio') return wrapPlainSpec(value);

  const { version, writtenBy } = value;
  if (version === 1) {
    if (value.sequence !== undefined)
      throw new ProjectFormatError('Version 1 projects cannot contain a sequence.');
    refuseSocialLayouts(value, version);
    return migrateV1(value);
  }
  // Version 3 is version 2's shape with a map's saved form (`savedFormatVersion`); a version 2
  // file with a `geography`, written while maps were being built, reads the same way. Version 5
  // adds `socialLayouts` and exists only while the chart has at least one.
  if (version === 2 || version === 3 || version === 4 || version === 5) {
    if (version !== 5) refuseSocialLayouts(value, version);
    const checked = checkV2Fields(value);
    return {
      ...checked,
      format: 'openchart-studio',
      version: 2,
      chartType: deriveChartType(checked.spec),
      // Checked against the saved note list, before any id repair can rename a note.
      ...(version === 5 && {
        socialLayouts: checkSocialLayouts(checked.spec, value.socialLayouts),
      }),
    };
  }
  if (typeof version === 'number' && Number.isInteger(version) && version > LATEST_FORMAT_VERSION)
    throw new NewerProjectError(typeof writtenBy === 'string' ? writtenBy : undefined);
  throw new ProjectFormatError(
    `This Studio project version is not supported: ${describeVersion(version)}.`,
  );
}

/**
 * The in-memory (version 2) project `value` holds: a version 2, 3, 4 or 5 envelope with its chart type derived (unknown
 * top-level keys and reserved fields kept verbatim), a version 1 envelope
 * migrated, or a plain OpenChart spec wrapped as a new project with a derived
 * `chartType`. Whatever the version, every annotation in the base chart and
 * its breakpoint overrides comes back with a usable id. Size layouts (`socialLayouts`) are read
 * only from version 5, which needs at least one, and must name text notes that exist.
 * @throws NewerProjectError when `version` is above 5 or a newer writer saved unsupported recipe kinds or fields.
 * @throws {ProjectUpgradeError} When a version 1 envelope fails to migrate.
 * @throws {ProjectFormatError} When the version, spec, or a project field is invalid.
 */
export function parseEnvelope(value: unknown): StudioProjectV2 {
  const project = readEnvelope(value);
  const spec = withAnnotationIds(project.spec);
  if (project.socialLayouts) checkSocialReferences(spec, project.socialLayouts);
  return spec === project.spec ? project : { ...project, spec };
}
