/** Authored accessible descriptions for chart documents. */
import { updateSpec } from '../project';
import { chartOf, type SupportedSpec } from '../spec-kind';
import { callInput, defineOperation, readString } from './define';
import type { AnyOperationDef } from './types';

/** Alt-text operations in registry order. @throws Through parse and run. */
export const altTextOperations = [
  defineOperation({
    name: 'text.setAltText',
    callInput: callInput<{ text: string }>(),
    parse: (input) => ({ text: readString(input, 'text').trim() }),
    label: ({ text }) => (text ? 'Set the alt text' : 'Use automatic alt text'),
    run(project, { text }) {
      // A chart also drops its legacy top-level description; the text lives in a11y.
      const { a11y, ...rest } = project.spec;
      if (chartOf(project.spec)) delete (rest as { description?: string }).description;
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
  return spec.a11y?.description ?? chart?.description ?? '';
}
