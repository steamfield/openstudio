/** Covers list_operations: the short index, entries by name, and what it refuses. */
import { expect, onTestFinished, test } from 'bun:test';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { textResult } from '../../src/mcp/results';
import { mcpClient } from '../helpers/mcp-client';
import { clean, textOf } from '../helpers/mcp-results';

const INDEX_LIMIT = 20_000;

/** A call to list_operations with `args`, over a client closed after the test. */
async function listed(args: Record<string, unknown>) {
  const { client } = await mcpClient({ era: 'modern' });
  onTestFinished(() => client.close());
  return clean(await client.callTool({ name: 'list_operations', arguments: args }));
}

const refusal = (message: string) => ({ ...textResult(message), isError: true });

test('with no arguments it is a short index of every operation under its area', async () => {
  const result = await listed({});
  expect(result.isError).not.toBe(true);
  const text = textOf(result);
  const sections = text.split('\n\n');
  expect(sections.pop()).toBe(
    'For inputs, call list_operations with names, such as {"names":["text.set"]}, or with one area, such as {"area":"text"}.',
  );
  const indexed = sections.flatMap((section) => {
    const [area, ...lines] = section.split('\n');
    const names = lines.map((line) => /^- (\S+): \S/.exec(line)?.[1] ?? `unreadable: ${line}`);
    expect(names.filter((name) => !name.startsWith(`${area}.`))).toEqual([]);
    return names;
  });
  expect(indexed.sort()).toEqual(
    assistantTools()
      .map(({ operation }): string => operation)
      .sort(),
  );
  expect(text.length).toBeLessThan(INDEX_LIMIT);
});

test('an index line holds only the first sentence of the description', async () => {
  const lines = textOf(await listed({})).split('\n');
  expect(lines.filter((line) => line.startsWith('- text.'))).toEqual([
    '- text.set: Set the title, subtitle (description), source, byline or footer (notes) text.',
    '- text.setAltText: Set the accessible description of the visualization.',
    '- text.setSourceLink: Link the existing source name to an http:// or https:// URL; adding a link is refused when there is no source name yet.',
  ]);
});

test('names give full entries in the order asked', async () => {
  const names = ['text.set', 'colors.setHighlight', 'axis.setTitle'];
  const entries = names.map((name) => {
    const tool = assistantTools().find(({ operation }) => operation === name);
    return { name, description: tool?.description, inputSchema: tool?.input };
  });
  expect(entries.every(({ inputSchema }) => inputSchema !== undefined)).toBe(true);
  expect(await listed({ names })).toEqual(textResult(JSON.stringify(entries)));
});

test.each([
  [
    'an unknown name among known ones',
    { names: ['text.set', 'text.sett'] },
    '“text.sett” is not an operation agents can use. Call list_operations with no arguments for the names.',
  ],
  [
    'an operation agents may not use',
    { names: ['document.replaceSpec'] },
    '“document.replaceSpec” is not an operation agents can use. Call list_operations with no arguments for the names.',
  ],
  ['an empty list', { names: [] }, '“names” must list at least one operation, such as text.set.'],
  [
    'an area and names together',
    { area: 'text', names: ['text.set'] },
    'Send area or names, not both.',
  ],
])('%s is refused', async (_case, args, message) => {
  expect(await listed(args)).toEqual(refusal(message));
});
