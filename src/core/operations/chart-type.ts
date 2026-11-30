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
import {
  callInput,
  defineOperation,
  readObject,
  readOneOf,
  readOptional,
  readString,
} from './define';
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

function readComposition(input: unknown): Composition {
  const type = readString(input, 'type');
  if (isComposition(type)) return type;
  throw new OperationInputError(`“type” must be one of ${Object.keys(TILE_NAMES).join(', ')}.`);
}

function readCompositionRoles(input: unknown): CompositionRoles {
  readObject(input, 'roles');
  return {
    x: readString(input, ['roles', 'x']),
    y: readString(input, ['roles', 'y']),
    series: readString(input, ['roles', 'series']),
    end: readString(input, ['roles', 'end']),
  };
}

function readRecommendationRoles(input: unknown): RecommendationRoles {
  readObject(input, 'roles');
  const roles: RecommendationRoles = {};
  for (const role of RECOMMENDATION_ROLES) {
    const field = readOptional(input, ['roles', role], readString);
    if (field !== undefined) roles[role] = field;
  }
  return roles;
}

function readSuggestionInput(input: unknown): SuggestionInput {
  const id = readString(input, 'id');
  const question = readOptional(input, 'question', (from, field) =>
    readOneOf(from, field, DESIGN_QUESTIONS),
  );
  const roles = readOptional(input, 'roles', readRecommendationRoles);
  if (question === undefined && roles === undefined) return { id };
  return {
    id,
    query: {
      // Each half of the query is required once the other is given.
      question: question ?? readOneOf(input, 'question', DESIGN_QUESTIONS),
      roles: roles ?? readRecommendationRoles(input),
    },
  };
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
export const chartTypeOperations = [
  /**
   * Chooses a chart `type` using optional draft `roles`.
   * When `roles` is omitted, the operation uses the project's current encoding roles.
   * For a map or table, it uses the first two available fields.
   */
  defineOperation({
    name: 'chartType.choose',
    callInput: callInput<{ type: Composition; roles?: CompositionRoles }>(),
    parse(input) {
      return {
        type: readComposition(input),
        roles: readOptional(input, 'roles', readCompositionRoles),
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
    callInput: callInput<{ type: Composition; roles: CompositionRoles }>(),
    parse: (input) => ({
      type: readComposition(input),
      roles: readCompositionRoles(input),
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
    callInput: callInput<{ id: string; question?: DesignQuestion; roles?: RecommendationRoles }>(),
    parse: readSuggestionInput,
    label: (input, project) => `Use the suggestion “${findSuggestion(project.spec, input).title}”`,
    run(project, input) {
      const spec = suggestionSpec(project.spec, findSuggestion(project.spec, input));
      if (spec) return updateSpec(project, spec);
      throw new OperationRefusedError('This suggestion uses a chart type the editor cannot show.');
    },
  }),
] as const satisfies readonly AnyOperationDef[];
