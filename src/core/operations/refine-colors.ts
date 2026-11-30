/** Color operations shared by Refine and scripts. */
import {
  type ChartSpec,
  type EncodingChannel,
  SEQUENTIAL_PALETTES,
  SUPPORTED_SCHEME_NAMES,
} from '@opendata-ai/openchart-core';
import { deriveChartType, markOf } from '../chart-type';
import { seriesField } from '../chart-types/shape';
import { encodingRows } from '../composition';
import { highlightOf } from '../refine/color-controls';
import { requireRefineOperation } from '../refine/controls';
import { itemNoun } from '../refine/orientation';
import { paletteName } from '../refine/palettes';
import { categoryField, seriesNames, withSeriesColor } from '../series-style';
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
import { type AnyOperationDef, OperationRefusedError } from './types';

function withCategoryColor(chart: ChartSpec): ChartSpec {
  const type = deriveChartType(chart);
  const field = categoryField(chart);
  if (
    !['bar', 'column', 'split-bars'].includes(type) ||
    'field' in (chart.encoding.color ?? {}) ||
    !field
  )
    return chart;
  return checkedEncoding(chart, {
    ...chart.encoding,
    color: { field, type: 'nominal', legend: null },
  });
}

function withPalette(chart: ChartSpec, scheme: string | null): ChartSpec {
  const color = chart.encoding.color;
  if (!color || !('field' in color))
    throw new OperationRefusedError('This chart has one color. Color the bars by category first.');
  const next = { ...color, scale: { ...color.scale } };
  delete next.scale.range;
  if (scheme === null) delete next.scale.scheme;
  else next.scale.scheme = scheme;
  return checkedEncoding(chart, { ...chart.encoding, color: next });
}

function withByValue(chart: ChartSpec, scheme: string | null): ChartSpec {
  const encoding = { ...chart.encoding };
  if (scheme === null) {
    // Only value coloring is turned off; category colors are not this control's to remove.
    const color = encoding.color;
    if (!color || !('field' in color) || color.type !== 'quantitative') return chart;
    delete encoding.color;
    return checkedEncoding(chart, encoding);
  }
  const value = [encoding.x, encoding.y].find((channel) => channel?.type === 'quantitative');
  if (!value) throw new OperationRefusedError('This chart has no value axis.');
  encoding.color = { field: value.field, type: 'quantitative', scale: { scheme } };
  const mark = typeof chart.mark === 'string' ? chart.mark : { ...chart.mark };
  if (typeof mark === 'object') {
    delete mark.fill;
    delete mark.stroke;
    if ('color' in mark) delete mark.color;
  }
  const next = checkedEncoding(chart, encoding);
  next.mark = mark;
  return next;
}

function withUnmutedColors(chart: ChartSpec, edit: (chart: ChartSpec) => ChartSpec): ChartSpec {
  const color = chart.encoding.color;
  if (!color || !('field' in color) || color.highlight === undefined) return edit(chart);
  const unhighlighted = { ...color };
  delete unhighlighted.highlight;
  const changed = edit(checkedEncoding(chart, { ...chart.encoding, color: unhighlighted }));
  return checkedEncoding(changed, {
    ...changed.encoding,
    color: { ...color, ...changed.encoding.color, highlight: color.highlight },
  });
}

function withHighlightColor(chart: ChartSpec, color: string): ChartSpec {
  const values = highlightOf(chart);
  if (!values.length) throw new OperationRefusedError('Turn on highlight first.');
  return withUnmutedColors(chart, (unhighlighted) =>
    values.reduce((next, name) => withSeriesColor(next, name, color), unhighlighted),
  );
}

function withSingleColor(chart: ChartSpec, color: string): ChartSpec {
  if (seriesField(chart))
    throw new OperationRefusedError(
      'One color would merge the series. Use Highlight, or remove Group by in Columns.',
    );
  const encoding = { ...chart.encoding };
  delete encoding.color;
  const next = checkedEncoding(chart, encoding);
  const mark = typeof chart.mark === 'string' ? { type: chart.mark } : { ...chart.mark };
  if ('color' in mark) delete mark.color;
  if ('fill' in mark) delete mark.fill;
  if ('stroke' in mark) delete mark.stroke;
  if (mark.type === 'line') next.mark = { ...mark, stroke: color };
  else if (mark.type === 'area') next.mark = { ...mark, fill: color, stroke: color };
  else next.mark = { ...mark, fill: color };
  return next;
}

function highlightChannel(chart: ChartSpec): EncodingChannel {
  const color = chart.encoding.color;
  if (color && 'field' in color) return color;
  const field = categoryField(chart);
  const category = [chart.encoding.x, chart.encoding.y].find((channel) => channel?.field === field);
  const categoryType = category?.type;
  if (
    field &&
    (categoryType === 'nominal' ||
      categoryType === 'ordinal' ||
      (deriveChartType(chart) === 'column' && categoryType === 'temporal'))
  )
    return { field, type: 'nominal', legend: null };
  throw new OperationRefusedError(
    'Highlight needs series or categories. Choose a Group by column in Chart type first.',
  );
}

function withHighlight(chart: ChartSpec, values: string[]): ChartSpec {
  if (!values.length) {
    const color = chart.encoding.color;
    if (!color || !('field' in color)) return chart;
    const next = { ...color };
    delete next.highlight;
    return checkedEncoding(chart, { ...chart.encoding, color: next });
  }
  const color = highlightChannel(chart);
  const names = seriesNames(
    checkedEncoding(chart, { ...chart.encoding, color }),
    encodingRows(chart),
  );
  for (const value of values) {
    if (!names.includes(value))
      throw new OperationRefusedError(
        `There is no ${value || 'blank'} ${['bar', 'column', 'split-bars'].includes(deriveChartType(chart)) ? itemNoun(chart) : 'series'} in this chart.`,
      );
  }
  const next = { ...color, highlight: values };
  return checkedEncoding(chart, { ...chart.encoding, color: next });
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
        : `Color the ${deriveChartType(project.spec) === 'column' ? 'columns' : 'bars'} by value with the ${paletteName(scheme)} palette`,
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
      const noun =
        chart && ['bar', 'column', 'split-bars'].includes(deriveChartType(chart))
          ? itemNoun(chart)
          : 'series';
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
      const noun =
        chart && markOf(chart) === 'arc'
          ? 'slice'
          : chart && ['bar', 'column', 'split-bars'].includes(deriveChartType(chart))
            ? itemNoun(chart)
            : 'series';
      return `Highlight ${values.length} ${noun === 'series' ? noun : `${noun}s`}`;
    },
    run: (project, { values }) => {
      requireRefineOperation(project, 'colors.setHighlight');
      return chartEdit(project, (chart) => withHighlight(chart, values));
    },
  }),
] as const satisfies readonly AnyOperationDef[];
