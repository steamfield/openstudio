/** Authored accessible descriptions for chart documents. */
import { updateSpec } from '../project';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { callInput, defineOperation, readString } from './define';
import { type AnyOperationDef, OperationRefusedError } from './types';

/** Alt-text operations in registry order. @throws Through parse and run. */
export const altTextOperations = [
  defineOperation({
    name: 'text.setAltText',
    callInput: callInput<{ text: string }>(),
    parse: (input) => ({ text: readString(input, 'text').trim() }),
    label: ({ text }) => (text ? 'Set the alt text' : 'Use automatic alt text'),
    run(project, { text }) {
      const chart = chartOf(project.spec);
      if (!chart)
        throw new OperationRefusedError(
          'Alt text applies to charts. Tables and maps describe themselves.',
        );
      const { description: _description, a11y, ...rest } = chart;
      const { description: _alt, ...otherA11y } = a11y ?? {};
      const nextA11y = text ? { ...otherA11y, description: text } : otherA11y;
      return updateSpec(project, {
        ...rest,
        ...(Object.keys(nextA11y).length ? { a11y: nextA11y } : {}),
      });
    },
  }),
] as const satisfies readonly AnyOperationDef[];

/** Reads authored alt text. @throws Never. */
export function altTextOf(spec: SupportedSpec): string {
  const chart = chartOf(spec);
  return chart ? (chart.a11y?.description ?? chart.description ?? '') : '';
}
