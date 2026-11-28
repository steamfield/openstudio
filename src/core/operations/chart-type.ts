/**
 * Operations for the Chart type tab: compositions, roles and suggestions.
 */
import type { DesignQuestion } from '@opendata-ai/openchart-core';
import { type RecommendationRoles, recommendCompositions } from '@opendata-ai/openchart-engine';
import { pickedSpec, suggestionSpec, TILE_NAMES } from '../chart-type';
import {
  type Composition,
  CompositionError,
  type CompositionRoles,
  compose,
  defaultRoles,
  encodingRows,
  isComposition,
} from '../composition';
import { type StudioProject, updateSpec } from '../project';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { defineOperation, readOneOf, readString } from './define';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

interface SuggestionQuery {
  question: DesignQuestion;
  roles: RecommendationRoles;
}

interface SuggestionInput {
  id: string;
  query?: SuggestionQuery;
}

const DESIGN_QUESTIONS = [
  'comparison',
  'change',
  'distribution',
  'composition',
  'geography',
  'relationships',
] as const;

const RECOMMENDATION_ROLES = ['category', 'measure', 'time', 'series', 'secondMeasure'] as const;

function optionalField(input: unknown, field: string): unknown {
  if (typeof input !== 'object' || input === null) return undefined;
  return Object.getOwnPropertyDescriptor(input, field)?.value;
}

function readComposition(input: unknown): Composition {
  const type = readString(input, 'type');
  if (isComposition(type)) return type;
  throw new OperationInputError(`“type” must be one of ${Object.keys(TILE_NAMES).join(', ')}.`);
}

function readRolesObject(input: unknown): object {
  if (typeof input === 'object' && input !== null && !Array.isArray(input)) return input;
  throw new OperationInputError('“roles” must be an object of field names.');
}

function readCompositionRoles(input: unknown): CompositionRoles {
  const roles = readRolesObject(input);
  return {
    x: readString(roles, 'x'),
    y: readString(roles, 'y'),
    series: readString(roles, 'series'),
    end: readString(roles, 'end'),
  };
}

function readSuggestionInput(input: unknown): SuggestionInput {
  const id = readString(input, 'id');
  const draftRoles = optionalField(input, 'roles');
  if (optionalField(input, 'question') === undefined && draftRoles === undefined) return { id };
  const question = readOneOf(input, 'question', DESIGN_QUESTIONS);
  const fields = readRolesObject(draftRoles);
  const roles: RecommendationRoles = {};
  for (const role of RECOMMENDATION_ROLES) {
    if (optionalField(fields, role) !== undefined) roles[role] = readString(fields, role);
  }
  return { id, query: { question, roles } };
}

/** The recommendation query implied by an existing chart's encodings. */
function defaultSuggestionQuery(spec: SupportedSpec): SuggestionQuery {
  const encoding = chartOf(spec)?.encoding;
  const x = encoding?.x;
  const y = encoding?.y;
  const time = x?.type === 'temporal' ? x.field : y?.type === 'temporal' ? y.field : undefined;
  const measure =
    x?.type === 'quantitative' ? x.field : y?.type === 'quantitative' ? y.field : undefined;
  if (time)
    return {
      question: 'change',
      roles: { time, measure, series: defaultRoles(spec).series || undefined },
    };
  if (x?.type === 'quantitative' && y?.type === 'quantitative') {
    return { question: 'relationships', roles: { measure, secondMeasure: y.field } };
  }
  const category = x?.type === 'quantitative' ? y?.field : x?.field;
  if (category) return { question: 'comparison', roles: { category, measure } };
  return { question: 'distribution', roles: { measure } };
}

function findSuggestion(spec: SupportedSpec, { id, query }: SuggestionInput) {
  const { question, roles } = query ?? defaultSuggestionQuery(spec);
  const { recommendations } = recommendCompositions(encodingRows(spec), question, roles);
  const suggestion = recommendations.find((recommendation) => recommendation.id === id);
  if (suggestion) return suggestion;
  throw new OperationRefusedError(`The suggestion “${id}” is unavailable for these fields.`);
}

function applyComposition(
  project: StudioProject,
  type: Composition,
  buildSpec: () => SupportedSpec | null,
): StudioProject {
  try {
    const spec = buildSpec();
    return spec ? { ...updateSpec(project, spec), chartType: type } : project;
  } catch (cause) {
    if (!(cause instanceof CompositionError)) throw cause;
    throw new OperationRefusedError(cause.message, { cause });
  }
}

function compositionLabel(type: Composition, { x, y }: CompositionRoles): string {
  if (type === 'table') return 'Apply Table composition';
  const axes = type === 'histogram' ? `${x} across` : `${x} across and ${y} up`;
  return `Plot ${axes} as ${TILE_NAMES[type]}`;
}

/** Every operation in this area, in the order the registry lists them. */
export const chartTypeOperations: readonly AnyOperationDef[] = [
  /**
   * Chooses a chart `type` using optional draft `roles`.
   * When `roles` is omitted, the operation uses the project's current encoding roles.
   * For a map or table, it uses the first two available fields.
   */
  defineOperation({
    name: 'chartType.choose',
    parse(input) {
      const type = readComposition(input);
      const draftRoles = optionalField(input, 'roles');
      return {
        type,
        roles: draftRoles === undefined ? undefined : readCompositionRoles(draftRoles),
      };
    },
    label: ({ type }) => `Change chart type to ${TILE_NAMES[type]}`,
    run: (project, { type, roles }) =>
      applyComposition(project, type, () =>
        pickedSpec(project.spec, type, roles, project.chartType),
      ),
  }),
  defineOperation({
    name: 'chartType.compose',
    parse: (input) => ({
      type: readComposition(input),
      roles: readCompositionRoles(optionalField(input, 'roles')),
    }),
    label: ({ type, roles }) => compositionLabel(type, roles),
    run: (project, { type, roles }) =>
      applyComposition(project, type, () => compose(project.spec, type, roles)),
  }),
  /**
   * Applies a suggestion by `id`. Supply optional `question` and `roles` together.
   * With both omitted, the project's encodings supply the roles. The question
   * defaults to `change` for a temporal axis, `relationships` for two numeric axes,
   * `comparison` for a category axis, or `distribution` otherwise.
   * @throws {OperationRefusedError} When the computed suggestions omit `id` or the suggestion uses an unsupported chart type.
   */
  defineOperation({
    name: 'chartType.applySuggestion',
    parse: readSuggestionInput,
    label: (input, project) => `Use the suggestion “${findSuggestion(project.spec, input).title}”`,
    run(project, input) {
      const spec = suggestionSpec(project.spec, findSuggestion(project.spec, input));
      if (spec) return updateSpec(project, spec);
      throw new OperationRefusedError('This suggestion uses a chart type the editor cannot show.');
    },
  }),
];
