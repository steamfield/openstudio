/** The same period rules apply to chat edits, candidate metadata and suggestions. */

import { acceptedSource } from '@openstudio/core/opendata/accepted-source';
import { queryOrigin } from '@openstudio/core/opendata/query-origin';
import { withRows } from '@openstudio/core/test/assistant-fixtures';
import { expect, it } from 'vitest';
import { runReply } from './loop';
import { call, done, REFUSAL_WARNING, setup, toolResultsAfter } from './loop.test-support';

const visits = withRows([{ Month: 'March', Visits: 77, '2023': 50, '2024': 80 }]);
const title = 'Visits in 2024';
const edit = call('e', 'text_set', { key: 'title', text: title });
const suggest = call('s', 'suggest_text', { field: 'description', options: [title] });
const candidate = call('c', 'start_candidate', { title, caption: 'Visitors, 2024' });
it('uses the accepted snapshot for chat, suggestions and both candidate modes with rows off', async () => {
  const saved = queryOrigin(
    { sql: 'SELECT * FROM city/visits WHERE year = ? ', params: [2024] },
    0,
  );
  if (!saved.ok) throw Error(saved.reason);
  const project = { ...visits, dataOrigin: saved.origin };
  const acceptedPublicSource = acceptedSource(project);
  for (const mode of ['edit', 'candidates', 'quick-candidates'] as const) {
    const s = setup(
      [[mode === 'edit' ? suggest : candidate, edit, done(1, 'toolCalls')], [done(2)]],
      undefined,
      project,
    );
    const options = { ...s.options, sendRows: false, mode, acceptedPublicSource };
    const change = { operation: 'text.set', label: 'Set the title to “Visits in 2024”' };
    expect((await runReply(options)).changes).toEqual([change]);
    expect(s.events).toEqual([
      mode === 'edit'
        ? { type: 'suggestions', field: 'description', options: [title] }
        : { type: 'candidate', title, caption: 'Visitors, 2024' },
      { type: 'change', change },
    ]);
  }
});
it('a mapping change in the batch replaces the previous year for subsequent edits', async () => {
  const mapping = (id: string, year: string) =>
    call(id, 'columns_set', { role: 'values', columns: [year] });
  const s = setup(
    [
      [mapping('a', '2024'), edit, done(1, 'toolCalls')],
      [mapping('b', '2023'), suggest, done(2, 'toolCalls')],
      [done(3)],
    ],
    undefined,
    visits,
  );
  expect((await runReply(s.options)).changes).toEqual([
    { operation: 'columns.set', label: 'Show 2024 as values' },
    { operation: 'text.set', label: 'Set the title to “Visits in 2024”' },
    { operation: 'columns.set', label: 'Show 2023 as values' },
  ]);
  expect(toolResultsAfter(s, 2).at(-1)).toEqual({
    id: 's',
    name: 'suggest_text',
    isError: true,
    content: `suggest_text failed: The figure “2024” is not supported. Use a value from the data, or compute it with compute_rows first.${REFUSAL_WARNING}`,
  });
});
it('checks each candidate against the mapping that follows it, up to the next candidate', async () => {
  const mapping = (year: string) => call(year, 'columns_set', { role: 'values', columns: [year] });
  const earlier = { title: 'Visits in 2023', caption: 'Visitors, 2023' };
  const s = setup(
    [
      [
        candidate,
        mapping('2024'),
        call('d', 'start_candidate', earlier),
        mapping('2023'),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ],
    undefined,
    visits,
  );
  await runReply({ ...s.options, mode: 'candidates' });
  expect(s.events).toEqual([
    { type: 'candidate', title, caption: 'Visitors, 2024' },
    {
      type: 'change',
      change: { operation: 'columns.set', label: 'Show 2024 as values' },
    },
    { type: 'candidate', ...earlier },
    {
      type: 'change',
      change: { operation: 'columns.set', label: 'Show 2023 as values' },
    },
  ]);
});
