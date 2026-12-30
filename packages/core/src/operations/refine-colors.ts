/** Color operations shared by Refine and scripts. */
import { SEQUENTIAL_PALETTES, SUPPORTED_SCHEME_NAMES } from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import { pickedNames } from '../merge-styles';
import type { StudioProject } from '../project';
import { highlightOf } from '../refine/color-controls';
import { requireRefineOperation } from '../refine/controls';
import { colorTargetNoun } from '../refine/orientation';
import { paletteName } from '../refine/palettes';
import { withSavedSetting } from '../refine/saved-settings';
import { categoryField, withSeriesColor } from '../series-style';
import { chartOf } from '../spec-kind';
import {
  callInput,
  defineOperation,
  type RefInput,
  readBoolean,
  readNullable,
  readObject,
  readOneOf,
  readOptional,
  readRef,
  readString,
  readStringList,
} from './define';
import { chartEdit } from './refine-chart-edit';
import { checkedEncoding, withNominalField } from './refine-chart-spec';
import { hexColor, seriesColorInput } from './refine-color-input';
import {
  withByValue,
  withCategoryColor,
  withExactColor,
  withHighlight,
  withHighlightColor,
  withPalette,
  withSingleColor,
  withUnmutedColors,
} from './refine-color-spec';
import { type AnyOperationDef, OperationInputError } from './types';

function seriesEdit(input: unknown) {
  const preserveOthers = readOptional(input, 'preserveOthers', readBoolean);
  if (preserveOthers && readObject(input, []).color === null) {
    const ref = readRef(input, 'ref');
    if (ref.kind !== 'series')
      throw new OperationInputError('“ref” must name a series, such as “series:Acme”.');
    return { ref, color: null, preserveOthers } as const;
  }
  const edit = seriesColorInput(input);
  return { ...edit, ...(preserveOthers === undefined ? {} : { preserveOthers }) };
}

// The scale also contains automatic swatches, frozen so that editing one never moves its neighbors.
function recordPicks(before: StudioProject, edited: StudioProject, names: string[]) {
  const color = chartOf(edited.spec)?.encoding.color;
  if (!color || !('field' in color)) return edited;
  const previous = chartOf(before.spec)?.encoding.color;
  const picked =
    previous && 'field' in previous && previous.field === color.field
      ? pickedNames(before, previous)
      : new Set<string>();
  for (const name of names) picked.add(name);
  return withSavedSetting(edited, 'picked', { field: color.field, names: [...picked] });
}

function reportReplacement(before: StudioProject, project: StudioProject) {
  const color = chartOf(before.spec)?.encoding.color;
  return color && 'condition' in color && project !== before
    ? { project, notice: 'Individual colors were replaced.' }
    : project;
}

/** Color operation definitions. @throws Through each operation's parse and run. */
export const refineColorOperations = [
  defineOperation({
    name: 'colors.setByValue',
    callInput: callInput<{ scheme: string | null }>(),
    parse: (input) => ({
      scheme: readNullable(input, 'scheme', (value, field) =>
        readOneOf(value, field, Object.keys(SEQUENTIAL_PALETTES)),
      ),
    }),
    label: ({ scheme }, project) =>
      scheme === null
        ? 'Stop coloring by value'
        : `Color the ${colorTargetNoun(chartOf(project.spec)) === 'column' ? 'columns' : 'bars'} by value with the ${paletteName(scheme)} palette`,
    run: (project, { scheme }) => {
      requireRefineOperation(project, 'colors.setByValue');
      const chart = chartOf(project.spec)!;
      const field = categoryField(chart);
      const { color } = chart.encoding;
      const active = color && 'field' in color && color.type === 'quantitative';
      const saved = project.refineSettings?.colors;
      const next = chartEdit(project, (current) => {
        const edited = withByValue(current, scheme);
        if (scheme !== null || !active || !saved || saved.field !== field) return edited;
        if (saved.paint && typeof edited.mark !== 'string')
          edited.mark = { ...saved.paint, ...edited.mark };
        if (saved.color) edited.encoding.color = saved.color;
        return edited;
      });
      if (scheme === null) return saved ? withSavedSetting(next, 'colors', undefined) : next;
      if (active || !field) return next;
      const paint = Object.fromEntries(
        Object.entries(chart.mark).filter(
          ([name, value]) => ['fill', 'stroke'].includes(name) && typeof value === 'string',
        ),
      );
      const hasPaint = Object.keys(paint).length > 0;
      return withSavedSetting(
        next,
        'colors',
        color || hasPaint
          ? { field, ...(color ? { color } : {}), ...(hasPaint ? { paint } : {}) }
          : undefined,
      );
    },
  }),
  defineOperation({
    name: 'colors.setHighlightColor',
    callInput: callInput<{ color: string }>(),
    parse: (input) => ({ color: hexColor(input) }),
    label: ({ color }) => `Set the highlight color to ${color}`,
    run: (project, { color }) => {
      requireRefineOperation(project, 'colors.setHighlightColor');
      return recordPicks(
        project,
        chartEdit(project, (chart) => withHighlightColor(chart, color)),
        highlightOf(chartOf(project.spec)!),
      );
    },
  }),
  defineOperation({
    name: 'colors.setField',
    callInput: callInput<{ field: string }>(),
    parse: (input) => readString(input, 'field'),
    label: (field) => (field ? `Color by ${field}` : 'Use one color'),
    run: (project, field) =>
      reportReplacement(
        project,
        chartEdit(project, (chart) =>
          checkedEncoding(chart, withNominalField(chart, 'color', field)),
        ),
      ),
  }),
  defineOperation({
    name: 'colors.setSeriesColor',
    callInput: callInput<
      | { ref: RefInput; color: string; preserveOthers?: boolean }
      | { ref: RefInput; color: null; preserveOthers: true }
    >(),
    parse: seriesEdit,
    label: ({ ref, color }, project) => {
      const chart = chartOf(project.spec);
      const noun = colorTargetNoun(chart);
      if (color === null) return `Reset the ${ref.name || 'blank'} ${noun} color`;
      return `Set the ${ref.name || 'blank'} ${noun} color to ${color}`;
    },
    run: (project, { ref, color, preserveOthers }) => {
      requireRefineOperation(project, 'colors.setSeriesColor');
      if (preserveOthers)
        return chartEdit(project, (chart) => withExactColor(chart, ref.name, color));
      return reportReplacement(
        project,
        recordPicks(
          project,
          chartEdit(project, (chart) =>
            withUnmutedColors(chart, (unhighlighted) =>
              withSeriesColor(withCategoryColor(unhighlighted), ref.name, color),
            ),
          ),
          [ref.name],
        ),
      );
    },
  }),
  defineOperation({
    name: 'colors.setPalette',
    callInput: callInput<{ scheme: string | null }>(),
    parse: (input) => ({
      scheme: readNullable(input, 'scheme', (value, field) =>
        readOneOf(value, field, SUPPORTED_SCHEME_NAMES),
      ),
    }),
    label: ({ scheme }) =>
      scheme === null ? 'Use the theme palette' : `Use the ${paletteName(scheme)} palette`,
    run: (project, { scheme }) => {
      requireRefineOperation(project, 'colors.setPalette');
      return reportReplacement(
        project,
        withSavedSetting(
          chartEdit(project, (chart) => withPalette(chart, scheme)),
          'picked',
          undefined,
        ),
      );
    },
  }),
  defineOperation({
    name: 'colors.setSingleColor',
    callInput: callInput<{ color: string }>(),
    parse: (input) => ({ color: hexColor(input) }),
    label: ({ color }) => `Use one color, ${color}`,
    run: (project, { color }) => {
      requireRefineOperation(project, 'colors.setSingleColor');
      return chartEdit(project, (chart) => withSingleColor(chart, color));
    },
  }),
  defineOperation({
    name: 'colors.setHighlight',
    callInput: callInput<{ values: string[]; color?: string }>(),
    parse: (input) => {
      const values = readStringList(input, 'values');
      const color = readOptional(input, 'color', hexColor);
      if (color === undefined) return { values };
      if (!values.length) throw new OperationInputError('Omit “color” when turning off highlight.');
      return { values, color };
    },
    label: ({ values, color }, project) => {
      if (!values.length) return 'Turn off highlight';
      const suffix = color ? ` in ${color}` : '';
      if (values.length === 1) return `Highlight ${values[0]}${suffix}`;
      const chart = chartOf(project.spec);
      const noun = chart && markOf(chart) === 'arc' ? 'slice' : colorTargetNoun(chart);
      return `Highlight ${values.length} ${noun === 'series' ? noun : `${noun}s`}${suffix}`;
    },
    run: (project, { values, color }) => {
      requireRefineOperation(project, 'colors.setHighlight');
      const edited = chartEdit(project, (chart) => {
        const highlighted = withHighlight(chart, values);
        return color ? withHighlightColor(highlighted, color) : highlighted;
      });
      return color ? recordPicks(project, edited, values) : edited;
    },
  }),
] as const satisfies readonly AnyOperationDef[];
