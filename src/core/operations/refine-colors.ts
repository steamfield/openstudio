/** Color operations shared by Refine and scripts. */
import { refLabel } from '../chart-ref';
import { withSeriesColor } from '../series-style';
import { callInput, defineOperation, type RefInput, readRef, readString } from './define';
import { chartEdit } from './refine-chart-edit';
import { checkedEncoding, withNominalField } from './refine-chart-spec';
import { type AnyOperationDef, OperationInputError } from './types';

function seriesColorInput(input: unknown) {
  const ref = readRef(input, 'ref');
  if (ref.kind !== 'series')
    throw new OperationInputError('“ref” must name a series, such as “series:Acme”.');
  const color = readString(input, 'color');
  if (!/^#[0-9a-f]{6}$/i.test(color))
    throw new OperationInputError('“color” must be a six-digit hex color beginning with #.');
  return { ref, color: color.toLowerCase() };
}

/** Color operation definitions. @throws Through each operation's parse and run. */
export const refineColorOperations = [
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
    label: ({ ref, color }, project) => `Set ${refLabel(ref, project)} color to ${color}`,
    run: (project, { ref, color }) =>
      chartEdit(project, (chart) => withSeriesColor(chart, ref.name, color)),
  }),
] as const satisfies readonly AnyOperationDef[];
