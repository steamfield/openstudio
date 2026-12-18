/** Candidates-mode behavior of `runReply`: candidate and call limits, and how refusals reset across candidates. */
import { describe, expect, it } from 'vitest';
import { runReply } from './loop';
import {
  call,
  done,
  REFUSAL_WARNING,
  setTitle,
  setup,
  start,
  titleChange,
  toolResultsAfter,
} from './loop-candidates.test-support';
import type { TurnEvent } from './model-client';

// Letters, not numbers, so titles pass the figure check.
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEF';

/** A distinct all-letter word for each index below 1024. */
const word = (index: number) => `${LETTERS[index % 32]}${LETTERS[Math.floor(index / 32)]}`;

describe('candidates-mode reply loop', () => {
  it('ends with the toolCalls limit after the six hundredth call', async () => {
    const titles = Array.from({ length: 600 }, (_, index) => `Title ${word(index)}`);
    const s = setup(
      [
        [
          start('c1', 'Revenue by company'),
          ...titles.map((text, index) => setTitle(`o${index}`, text)),
          done(1, 'toolCalls'),
        ],
      ],
      'candidates',
    );
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'limit', which: 'toolCalls' });
    expect(result.changes).toEqual(titles.slice(0, 599).map(titleChange));
  });

  it('finishes three charts built one call per round, eight rounds each', async () => {
    const charts = ['Revenue by company', 'Revenue trend', 'Revenue share'];
    const turns = charts.flatMap((title, chart) =>
      Array.from({ length: 8 }, (_, step) => [
        step === 0
          ? start(`c${chart}`, title)
          : setTitle(`o${chart}-${step}`, `Chart ${word(chart)} step ${word(step)}`),
        done(chart * 8 + step + 1, 'toolCalls'),
      ]),
    );
    const s = setup([...turns, [done(25)]], 'candidates');
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(s.client.requests).toHaveLength(25);
    expect(result.changes).toEqual(
      charts.flatMap((_, chart) =>
        Array.from({ length: 7 }, (_, step) =>
          titleChange(`Chart ${word(chart)} step ${word(step + 1)}`),
        ),
      ),
    );
  });

  it('ends with the turns limit on the two hundredth tool turn', async () => {
    const turns = Array.from({ length: 200 }, (_, index) => [
      index === 0
        ? start('c1', 'Revenue by company')
        : setTitle(`o${index}`, `Turn ${word(index)}`),
      done(index + 1, 'toolCalls'),
    ]);
    const s = setup(turns, 'candidates');
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'limit', which: 'turns' });
    expect(s.client.requests).toHaveLength(200);
    expect(result.changes).toEqual(
      Array.from({ length: 199 }, (_, index) => titleChange(`Turn ${word(index + 1)}`)),
    );
  });

  it('clears a tool’s previous refusal when another candidate starts', async () => {
    const s = setup(
      [
        [
          start('c1', 'One'),
          call('r1', 'text_set', { key: 'invalid', text: 'First' }),
          done(1, 'toolCalls'),
        ],
        [
          start('c2', 'Two'),
          call('r2', 'text_set', { key: 'invalid', text: 'Changed' }),
          setTitle('late', 'After refusal'),
          done(2, 'toolCalls'),
        ],
        [done(3)],
      ],
      'candidates',
    );
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual([titleChange('After refusal')]);
    expect(toolResultsAfter(s, 1)).toEqual([
      {
        id: 'c1',
        name: 'start_candidate',
        content:
          'Candidate 1 of at most 3 started from the chart as it was when the request was sent.',
        isError: false,
      },
      {
        id: 'r1',
        name: 'text_set',
        content:
          'text_set failed: “key” must be one of title, subtitle, source, byline, footer; received "invalid".' +
          REFUSAL_WARNING,
        isError: true,
      },
    ]);
    expect(s.events).toEqual([
      { type: 'candidate', title: 'One', caption: 'A caption' },
      { type: 'candidate', title: 'Two', caption: 'A caption' },
      { type: 'change', change: titleChange('After refusal') },
    ]);
    expect(s.applied).toEqual([
      { candidate: 2, call: { name: 'text.set', input: { key: 'title', text: 'After refusal' } } },
    ]);
  });

  it('a successful edit resets its refusals across candidate starts', async () => {
    const refused = (id: string): TurnEvent => call(id, 'text_set', { key: 'nowhere', text: 'x' });
    const s = setup(
      [
        [start('c1', 'One'), refused('r1'), setTitle('o1', 'One'), done(1, 'toolCalls')],
        [start('c2', 'Two'), setTitle('o2', 'Two'), done(2, 'toolCalls')],
        [start('c3', 'Three'), refused('r3'), setTitle('o3', 'Three'), done(3, 'toolCalls')],
        [done(4)],
      ],
      'candidates',
    );
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual([titleChange('One'), titleChange('Two'), titleChange('Three')]);
    expect(toolResultsAfter(s, 1).map(({ id, isError }) => ({ id, isError }))).toEqual([
      { id: 'c1', isError: false },
      { id: 'r1', isError: true },
      { id: 'o1', isError: false },
    ]);
    expect(toolResultsAfter(s, 3).map(({ id, isError }) => ({ id, isError }))).toEqual([
      { id: 'c3', isError: false },
      { id: 'r3', isError: true },
      { id: 'o3', isError: false },
    ]);
  });

  it('treats suggest_text as unknown in candidates mode and start_candidate as unknown in edit mode', async () => {
    const candidates = setup(
      [
        [
          call('s1', 'suggest_text', { field: 'title', options: ['Revenue'] }),
          done(1, 'toolCalls'),
        ],
        [done(2)],
      ],
      'candidates',
    );
    await runReply(candidates.options);
    const edit = setup([[start('c1', 'Revenue by company'), done(1, 'toolCalls')], [done(2)]]);
    await runReply(edit.options);
    expect([...candidates.events, ...edit.events]).toEqual([]);
    expect([...toolResultsAfter(candidates, 1), ...toolResultsAfter(edit, 1)]).toEqual([
      {
        id: 's1',
        name: 'suggest_text',
        content:
          'suggest_text failed: Unknown tool. Call one of the tools in this request.' +
          REFUSAL_WARNING,
        isError: true,
      },
      {
        id: 'c1',
        name: 'start_candidate',
        content:
          'start_candidate failed: Unknown tool. Call one of the tools in this request.' +
          REFUSAL_WARNING,
        isError: true,
      },
    ]);
    expect(edit.client.requests[0].system).toBe('System');
  });
});

it('lets the default suggestion work past four rounds and ends once a batch chooses a chart', async () => {
  const titles = ['First', 'Second', 'Third', 'Fourth'];
  const s = setup(
    [
      [start('start', 'Revenue'), done(1, 'toolCalls')],
      ...titles.map((title, index) => [setTitle(title, title), done(index + 2, 'toolCalls')]),
      [call('type', 'chartType_choose', { type: 'grouped-column' }), done(6, 'toolCalls')],
      [done(7)],
    ],
    'quick-candidates',
  );
  const result = await runReply(s.options);
  expect(result.ending).toEqual({ kind: 'done' });
  expect(result.changes).toEqual([
    ...titles.map(titleChange),
    { operation: 'chartType.choose', label: 'Change chart type to Grouped column' },
  ]);
  expect(s.client.requests).toHaveLength(6);
});
