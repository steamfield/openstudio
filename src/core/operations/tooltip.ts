/** Parses the authored list of tooltip columns. */
import type { EncodingChannel } from '@opendata-ai/openchart-core';
import { encodingFields, fieldChannel } from '../composition';
import { isNumberFormat } from '../number-format';
import { updateSpec } from '../project';
import { namesText } from '../replace-notice';
import { chartOf } from '../spec-kind';
import { callInput, defineOperation, readObject, readOptional, readString } from './define';
import { isDateFormat } from './refine-table';
import { type AnyOperationDef, OperationInputError, OperationRefusedError } from './types';

function readFields(input: unknown) {
  const object = readObject(input, []);
  if (!Array.isArray(object.fields))
    throw new OperationInputError('“fields” must be a list of columns.');
  return object.fields.map((field: unknown) => {
    readObject(field, []);
    const title = readOptional(field, 'title', readString)?.trim();
    const format = readOptional(field, 'format', readString);
    return {
      field: readString(field, 'field'),
      ...(title !== undefined ? { title } : {}),
      ...(format !== undefined ? { format } : {}),
    };
  });
}
function checkFormat(channel: EncodingChannel, format: string | undefined): void {
  if (!format) return;
  if (channel.type === 'quantitative' && !isNumberFormat(format))
    throw new OperationInputError(`“${format}” is not a number format, such as ,.1f.`);
  if (channel.type === 'temporal' && !isDateFormat(format))
    throw new OperationInputError(`“${format}” is not a date format, such as %b %Y.`);
}
/** Tooltip operations. @throws Through each operation's parse and run. */
export const tooltipOperations = [
  defineOperation({
    name: 'tooltip.set',
    callInput: callInput<{ fields: { field: string; title?: string; format?: string }[] }>(),
    parse: (input) => ({ fields: readFields(input) }),
    label: ({ fields }) =>
      fields.length
        ? `Show ${namesText(fields.map(({ field }) => field))} in tooltips`
        : 'Use the default tooltip',
    run(project, { fields }) {
      const chart = chartOf(project.spec);
      if (!chart) throw new OperationRefusedError('Tooltips apply to charts.');
      const available = new Set(encodingFields(chart));
      const seen = new Set<string>();
      const tooltip = fields.map(({ field, title, format }) => {
        if (!available.has(field))
          throw new OperationRefusedError(`There is no column “${field}”.`);
        if (seen.has(field)) throw new OperationRefusedError(`“${field}” is listed twice.`);
        seen.add(field);
        const channel = fieldChannel(chart, field);
        checkFormat(channel, format);
        return {
          ...channel,
          ...(title ? { title } : {}),
          ...(format ? { format } : {}),
        };
      });
      const next = { ...chart };
      next.encoding = { ...chart.encoding };
      if (tooltip.length) next.encoding.tooltip = tooltip;
      else delete next.encoding.tooltip;
      return updateSpec(project, next);
    },
  }),
] as const satisfies readonly AnyOperationDef[];
