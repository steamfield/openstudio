import { newProject, type StudioProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { describe, expect, it } from 'vitest';
import { runReply } from './loop';
import { call, done, history, REFUSAL_WARNING, setup as setupReply } from './loop.test-support';
import type { NativeMessage, TurnEvent } from './model-client';

const user: NativeMessage = {
  provider: 'openai',
  message: { role: 'user', content: 'Check the chart' },
};

const setup = (turns: readonly (readonly TurnEvent[])[], initial?: StudioProject) =>
  setupReply(turns, 'Check the chart', initial);

describe('second review reply rules', () => {
  it('moves the same column earlier twice against successive projects', async () => {
    const columns = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
    const initial = newProject(tableSpec([{ a: 'A', b: 'B', c: 'C' }], { columns }));
    const s = setup(
      [
        [
          call('first', 'tableColumn_moveEarlier', { ref: 'column:c' }),
          call('second', 'tableColumn_moveEarlier', { ref: 'column:c' }),
          done(1, 'toolCalls'),
        ],
        [done(2)],
      ],
      initial,
    );
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual(
      Array.from({ length: 2 }, () => ({
        operation: 'tableColumn.moveEarlier',
        label: 'Move the c column earlier',
      })),
    );
    expect(s.options.project()).toEqual({
      ...initial,
      sourceColumns: [columns[2], columns[0], columns[1]],
      spec: { ...initial.spec, columns: [columns[2], columns[0], columns[1]] },
    });
  });

  it('applies an A to B to A title sequence', async () => {
    const titles = ['Annual revenue', 'Revenue trend', 'Annual revenue'];
    const s = setup([
      [
        ...titles.map((text, i) => call(String(i), 'text_set', { key: 'title', text })),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ]);
    const initial = structuredClone(s.options.project());
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual(
      titles.map((text) => ({ operation: 'text.set', label: `Set the title to “${text}”` })),
    );
    expect(s.options.project()).toEqual({
      ...initial,
      spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title: titles[2] } },
    });
  });

  it('refuses an identical compute on unchanged project state and runs it again after an edit', async () => {
    const input = { transforms: [], columns: ['company'], limit: 1 };
    const s = setup([
      [
        call('first', 'compute_rows', input),
        call('repeat', 'compute_rows', input),
        call('edit', 'data_setFilter', { column: 'company', value: 'Amazon' }),
        call('changed', 'compute_rows', input),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ]);
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual([
      { operation: 'data.setFilter', label: 'Filter to company Amazon' },
    ]);
    expect(s.client.requests[1].messages.at(-1)).toEqual({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'first',
            name: 'compute_rows',
            content: JSON.stringify({
              columns: ['company'],
              rows: [{ company: 'Amazon' }],
              totalRows: 30,
              truncated: true,
            }),
            isError: false,
          },
          {
            id: 'repeat',
            name: 'compute_rows',
            content: `compute_rows failed: You already made that exact call in this reply. Make a different change or finish.${REFUSAL_WARNING}`,
            isError: true,
          },
          {
            id: 'edit',
            name: 'data_setFilter',
            content: 'Filter to company Amazon',
            isError: false,
          },
          {
            id: 'changed',
            name: 'compute_rows',
            content: JSON.stringify({
              columns: ['company'],
              rows: [{ company: 'Amazon' }],
              totalRows: 6,
              truncated: true,
            }),
            isError: false,
          },
        ],
      },
    });
  });

  it('refuses a third identical edit once the second changed nothing', async () => {
    const set = (id: string) => call(id, 'text_set', { key: 'title', text: 'Annual revenue' });
    const s = setup([[set('first'), set('second'), set('third'), done(1, 'toolCalls')], [done(2)]]);
    const initial = structuredClone(s.options.project());
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual(
      Array.from({ length: 2 }, () => ({
        operation: 'text.set',
        label: 'Set the title to “Annual revenue”',
      })),
    );
    expect(s.options.project()).toEqual({
      ...initial,
      spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title: 'Annual revenue' } },
    });
    expect(s.client.requests[1].messages.at(-1)?.message).toEqual({
      role: 'tool',
      results: [
        {
          id: 'first',
          name: 'text_set',
          content: 'Set the title to “Annual revenue”',
          isError: false,
        },
        {
          id: 'second',
          name: 'text_set',
          content: 'Set the title to “Annual revenue”',
          isError: false,
        },
        {
          id: 'third',
          name: 'text_set',
          content: `text_set failed: You already made that exact call in this reply. Make a different change or finish.${REFUSAL_WARNING}`,
          isError: true,
        },
      ],
    });
  });

  it('forgets a truncated annotation refusal after fifteen successful edits', async () => {
    const titles = Array.from({ length: 15 }, (_, i) => `Title ${String.fromCharCode(65 + i)}`);
    const s = setup([
      [
        call('bad', 'annotation_add', '{'),
        ...titles.map((text, i) => call(String(i), 'text_set', { key: 'title', text })),
        call('bad-again', 'annotation_add', '{'),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ]);
    const initial = structuredClone(s.options.project());
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual(
      titles.map((text) => ({ operation: 'text.set', label: `Set the title to “${text}”` })),
    );
    expect(s.options.project()).toEqual({
      ...initial,
      spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title: titles[14] } },
    });
    const message = s.client.requests[1].messages.at(-1)?.message;
    expect(message).toEqual({
      role: 'tool',
      results: [
        {
          id: 'bad',
          name: 'annotation_add',
          content: `annotation_add failed: Invalid JSON arguments. Send one JSON object that matches the tool's input schema.${REFUSAL_WARNING}`,
          isError: true,
        },
        ...titles.map((text, i) => ({
          id: String(i),
          name: 'text_set',
          content: `Set the title to “${text}”`,
          isError: false,
        })),
        {
          id: 'bad-again',
          name: 'annotation_add',
          content: `annotation_add failed: Invalid JSON arguments. Send one JSON object that matches the tool's input schema.${REFUSAL_WARNING}`,
          isError: true,
        },
      ],
    });
  });

  it('ends on the eighth refusal across tools with the last message', async () => {
    const s = setup([
      ...Array.from({ length: 8 }, (_, i) => [
        call(
          String(i),
          i % 2 ? 'suggest_text' : 'text_set',
          i % 2
            ? { field: 'title', options: [`Revenue ${99990 + i}`] }
            : { key: 'title', text: `Revenue ${99990 + i}` },
        ),
        done(i + 1, 'toolCalls'),
      ]),
      [done(9)],
    ]);
    const initial = structuredClone(s.options.project());
    expect(await runReply(s.options)).toEqual({
      ending: {
        kind: 'failed',
        operation: 'suggest_text',
        message:
          'The figure “99997” is not supported. Use a value from the data, or compute it with compute_rows first.',
      },
      messages: history,
      changes: [],
    });
    expect(s.client.requests.map(({ messages }) => messages.at(-1))).toEqual([
      user,
      ...Array.from({ length: 7 }, (_, i) => ({
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: String(i),
              name: i % 2 ? 'suggest_text' : 'text_set',
              content: `${i % 2 ? 'suggest_text' : 'text_set'} failed: The figure “${99990 + i}” is not supported. Use a value from the data, or compute it with compute_rows first.${REFUSAL_WARNING}`,
              isError: true,
            },
          ],
        },
      })),
    ]);
    expect(s.options.project()).toEqual(initial);
    expect(s.events).toEqual([]);
  });
});
