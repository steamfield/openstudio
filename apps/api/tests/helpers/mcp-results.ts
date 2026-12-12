/** The result projections shared by MCP protocol and map contracts. */
import { isPlainObject } from '@openstudio/core/project-format/fields';

export function clean(result: { content: unknown; isError?: boolean }) {
  return {
    content: result.content,
    ...(result.isError === undefined ? {} : { isError: result.isError }),
  };
}

export function textOf(result: { content: unknown }): string {
  if (!Array.isArray(result.content)) throw new Error('Expected MCP content blocks');
  return result.content
    .flatMap((block: unknown) =>
      isPlainObject(block) && block.type === 'text' && typeof block.text === 'string'
        ? [block.text]
        : [],
    )
    .join('\n');
}
