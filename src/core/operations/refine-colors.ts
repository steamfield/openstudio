/** Color operations shared by Refine and scripts. */
import { SEQUENTIAL_PALETTES, SUPPORTED_SCHEME_NAMES } from '@opendata-ai/openchart-core';
import { markOf } from '../chart-type';
import { requireRefineOperation } from '../refine/controls';
import { colorTargetNoun } from '../refine/orientation';
import { paletteName } from '../refine/palettes';
import { withSeriesColor } from '../series-style';
import { chartOf } from '../spec-kind';
import {
  callInput,
  defineOperation,
  type RefInput,
  readNullable,
  readOneOf,
  readString,
  readStringList,
} from './define';
import { chartEdit } from './refine-chart-edit';
import { checkedEncoding, withNominalField } from './refine-chart-spec';
import { hexColor, seriesColorInput } from './refine-color-input';
import {
  withByValue,
  withCategoryColor,
  withHighlight,
  withHighlightColor,
  withPalette,
  withSingleColor,
  withUnmutedColors,
} from './refine-color-spec';
import type { AnyOperationDef } from './types';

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
      return chartEdit(project, (chart) => withByValue(chart, scheme));
    },
  }),
  defineOperation({
    name: 'colors.setHighlightColor',
    callInput: callInput<{ color: string }>(),
    parse: (input) => ({ color: hexColor(input) }),
    label: ({ color }) => `Set the highlight color to ${color}`,
    run: (project, { color }) => {
      requireRefineOperation(project, 'colors.setHighlightColor');
      return chartEdit(project, (chart) => withHighlightColor(chart, color));
    },
  }),
  defineOperation({
    name: 'colors.setField',
    callInput: callInput<{ field: string }>(),
    parse: (input) => readString(input, 'field'),
    label: (field) => (field ? `Color by ${field}` : 'Use one color'),
    run: (project, field) =>
      chartEdit(project, (chart) =>
        checkedEncoding(chart, withNominalField(chart, 'color', field)),
      ),
  }),
  defineOperation({
    name: 'colors.setSeriesColor',
    callInput: callInput<{ ref: RefInput; color: string }>(),
    parse: seriesColorInput,
    label: ({ ref, color }, project) => {
      const chart = chartOf(project.spec);
      const noun = colorTargetNoun(chart);
      return `Set the ${ref.name || 'blank'} ${noun} color to ${color}`;
    },
    run: (project, { ref, color }) => {
      requireRefineOperation(project, 'colors.setSeriesColor');
      return chartEdit(project, (chart) =>
        withUnmutedColors(chart, (unhighlighted) =>
          withSeriesColor(withCategoryColor(unhighlighted), ref.name, color),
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
      return chartEdit(project, (chart) => withPalette(chart, scheme));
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
    callInput: callInput<{ values: string[] }>(),
    parse: (input) => ({ values: readStringList(input, 'values') }),
    label: ({ values }, project) => {
      if (!values.length) return 'Turn off highlight';
      if (values.length === 1) return `Highlight ${values[0]}`;
      const chart = chartOf(project.spec);
      const noun = chart && markOf(chart) === 'arc' ? 'slice' : colorTargetNoun(chart);
      return `Highlight ${values.length} ${noun === 'series' ? noun : `${noun}s`}`;
    },
    run: (project, { values }) => {
      requireRefineOperation(project, 'colors.setHighlight');
      return chartEdit(project, (chart) => withHighlight(chart, values));
    },
  }),
] as const satisfies readonly AnyOperationDef[];
