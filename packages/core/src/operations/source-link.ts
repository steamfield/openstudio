/** Source links preserve the authored source name. */
import { isSafeLink } from '@opendata-ai/openchart-core';
import { updateSpec } from '../project';
import { callInput, defineOperation, readString } from './define';
import { type AnyOperationDef, OperationRefusedError } from './types';

function validLink(href: string): boolean {
  try {
    const url = new URL(href);
    return (url.protocol === 'http:' || url.protocol === 'https:') && isSafeLink(href);
  } catch {
    return false;
  }
}

/** Source-link operations in registry order. @throws Through parse and run. */
export const sourceLinkOperations = [
  defineOperation({
    name: 'text.setSourceLink',
    callInput: callInput<{ href: string }>(),
    parse: (input) => ({ href: readString(input, 'href').trim() }),
    label: ({ href }) => (href ? `Link the source to ${href}` : 'Remove the source link'),
    run(project, { href }) {
      if (href && !validLink(href))
        throw new OperationRefusedError('Enter a link that starts with http:// or https://.');
      const source = project.spec.chrome?.source;
      if (!href && (source === undefined || typeof source === 'string')) return project;
      const text = typeof source === 'string' ? source : (source?.text ?? '');
      if (href && !text.trim())
        throw new OperationRefusedError('Add a source name first, then its link.');
      const {
        href: _href,
        text: _text,
        ...authored
      } = typeof source === 'object' ? source : { text };
      const linked = href
        ? { ...authored, text, href }
        : Object.keys(authored).length
          ? { ...authored, text }
          : text;
      return updateSpec(project, {
        ...project.spec,
        chrome: { ...project.spec.chrome, source: linked },
      });
    },
  }),
] as const satisfies readonly AnyOperationDef[];
