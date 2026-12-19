/** Progress follows the actual sequence of requests and tool work. */
import { expect, it } from 'vitest';
import { runReply } from './loop';
import { call, done, setup } from './loop.test-support';

it('reports each round and tool in order, including calls refused during validation', async () => {
  const s = setup([
    [
      call('1', 'unlisted', {}),
      call('2', 'text_set', { key: 'title', text: 'Sales' }),
      done(1, 'toolCalls'),
    ],
    [done(2)],
  ]);
  const activity: string[] = [];
  const result = await runReply({
    ...s.options,
    onTurnStart: (round) => activity.push(`Round ${round}`),
    onToolStart: (name) => activity.push(`Checking ${name}`),
    onToolSettled: (name, ok) => activity.push(`${name} ${ok ? 'done' : 'refused'}`),
  });
  expect(result.ending).toEqual({ kind: 'done' });
  expect(activity).toEqual([
    'Round 1',
    'Checking unlisted',
    'unlisted refused',
    'Checking text_set',
    'text_set done',
    'Round 2',
  ]);
});

it.each([
  [undefined, 65536],
  [8192, 8192],
  [100000, 65536],
  [-1, 65536],
  [0.25, 65536],
  [NaN, 65536],
])(
  'uses the shared output ceiling or a lower valid model maximum of %s',
  async (maxOutputTokens, expected) => {
    const s = setup([[done(1)]]);
    await runReply({ ...s.options, maxOutputTokens });
    expect(s.client.requests.map((request) => request.maxTokens)).toEqual([expected]);
  },
);
