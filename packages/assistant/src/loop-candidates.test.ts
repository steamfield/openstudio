/** Candidates-mode behavior of `runReply`, driven through a scripted `ModelClient`. */

import { readFileSync } from 'node:fs';
import { CANDIDATE_TOOL } from '@openstudio/core/assistant/candidate';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { assistantTools } from '@openstudio/core/assistant/tools';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import { describe, expect, it } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
import {
  CANDIDATE_LIMITS,
  CANDIDATES_PROMPT,
  type ReplyEvent,
  type ReplyOptions,
  runReply,
} from './loop';
import type { NativeMessage, ToolResult, TurnEvent } from './model-client';

const REFUSAL_WARNING =
  ' A successful call resets refusals. Otherwise, the same message twice for this tool, six refusals from this tool, or eight across all tools ends the reply. Change the input or finish.';

const native = (turn: number): NativeMessage => ({
  provider: 'openai',
  message: { role: 'assistant', turn },
});
const done = (turn: number, stop: 'end' | 'toolCalls' = 'end'): TurnEvent => ({
  type: 'done',
  stop,
  native: native(turn),
});
const call = (id: string, name: string, input: unknown): TurnEvent => ({
  type: 'toolCall',
  id,
  name,
  input,
});
const start = (id: string, title: string, caption = 'A caption'): TurnEvent =>
  call(id, 'start_candidate', { title, caption });
const setTitle = (id: string, text: string): TurnEvent =>
  call(id, 'text_set', { key: 'title', text });
// Letters, not numbers, so titles pass the figure check.
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEF';
/** A distinct all-letter word for each index below 1024. */
const word = (index: number) => `${LETTERS[index % 32]}${LETTERS[Math.floor(index / 32)]}`;
const titleChange = (text: string) => ({
  operation: 'text.set',
  label: `Set the title to “${text}”`,
});

const base = parseProject(
  readFileSync(
    new URL('../../core/src/evaluation/fixtures/revenue.studio.json', import.meta.url),
    'utf8',
  ),
);

/** A candidates-mode reply whose `apply` writes to a fresh copy per candidate, as the session does. */
function setup(turns: readonly (readonly TurnEvent[])[], mode?: ReplyOptions['mode']) {
  const client = scriptedClient(turns);
  let scratch: StudioProject = base;
  const applied: { candidate: number; call: OperationCall }[] = [];
  const events: ReplyEvent[] = [];
  let candidate = 0;
  const options: ReplyOptions = {
    client,
    model: 'test-model',
    system: 'System',
    messages: [],
    request: 'Show revenue',
    tools: assistantTools(),
    project: () => scratch,
    apply: (operation) => {
      const result = applyOperation(scratch, operation, { newId: () => 'id', now: () => 0 });
      if (!result.ok) return { ok: false, message: result.message };
      applied.push({ candidate, call: operation });
      scratch = result.project;
      return { ok: true, label: result.label };
    },
    sendRows: true,
    signal: new AbortController().signal,
    onEvent: (event) => {
      events.push(event);
      if (event.type === 'candidate') {
        candidate += 1;
        scratch = base;
      }
    },
    ...(mode === undefined ? {} : { mode }),
  };
  return { client, options, events, applied };
}

/** The tool results the loop sent back in the request after `turn`. */
function toolResultsAfter(s: ReturnType<typeof setup>, turn: number): ToolResult[] {
  const message = s.client.requests[turn].messages.at(-1)?.message;
  if (typeof message !== 'object' || message === null || !('results' in message))
    throw new Error(`Expected tool results in request ${turn + 1}.`);
  return message.results as ToolResult[];
}

describe('candidates-mode reply loop', () => {
  it('sends start_candidate instead of suggest_text, the candidates prompt and its limits', async () => {
    expect(CANDIDATE_LIMITS).toEqual({ toolCalls: 60, turns: 24, maxTokens: 4096 });
    const s = setup([[done(1)]], 'candidates');
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages: [
        { provider: 'openai', message: { role: 'user', content: 'Show revenue' } },
        native(1),
      ],
      changes: [],
    });
    expect(s.client.requests).toHaveLength(1);
    const [request] = s.client.requests;
    expect(request.system).toBe(`System\n\n${CANDIDATES_PROMPT}`);
    expect(request.maxTokens).toBe(4096);
    expect(request.tools.map((tool) => tool.name).sort()).toEqual(
      [...assistantTools().map((tool) => tool.name), COMPUTE_TOOL.name, CANDIDATE_TOOL.name].sort(),
    );
    expect(request.tools.find((tool) => tool.name === CANDIDATE_TOOL.name)).toEqual(CANDIDATE_TOOL);
  });

  it('opens three candidates and routes each following call to apply in order', async () => {
    const s = setup(
      [
        [
          start('c1', 'Revenue by company'),
          setTitle('o1', 'Revenue by company'),
          start('c2', 'Revenue trend', 'Shows the change'),
          done(1, 'toolCalls'),
        ],
        [
          setTitle('o2', 'Revenue trend'),
          call('o3', 'text_set', { key: 'subtitle', text: 'Over time' }),
          start('c3', 'Revenue share'),
          setTitle('o4', 'Revenue share'),
          done(2, 'toolCalls'),
        ],
        [done(3)],
      ],
      'candidates',
    );
    const changes = [
      titleChange('Revenue by company'),
      titleChange('Revenue trend'),
      { operation: 'text.set', label: 'Set the description to “Over time”' },
      titleChange('Revenue share'),
    ];
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(result.changes).toEqual(changes);
    expect(s.events).toEqual([
      { type: 'candidate', title: 'Revenue by company', caption: 'A caption' },
      { type: 'change', change: changes[0] },
      { type: 'candidate', title: 'Revenue trend', caption: 'Shows the change' },
      { type: 'change', change: changes[1] },
      { type: 'change', change: changes[2] },
      { type: 'candidate', title: 'Revenue share', caption: 'A caption' },
      { type: 'change', change: changes[3] },
    ]);
    expect(s.applied).toEqual([
      {
        candidate: 1,
        call: { name: 'text.set', input: { key: 'title', text: 'Revenue by company' } },
      },
      { candidate: 2, call: { name: 'text.set', input: { key: 'title', text: 'Revenue trend' } } },
      { candidate: 2, call: { name: 'text.set', input: { key: 'subtitle', text: 'Over time' } } },
      { candidate: 3, call: { name: 'text.set', input: { key: 'title', text: 'Revenue share' } } },
    ]);
    expect(toolResultsAfter(s, 1).map(({ isError }) => isError)).toEqual([false, false, false]);
    expect(toolResultsAfter(s, 2).map(({ isError }) => isError)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('refuses an operation call before any candidate with an error naming start_candidate', async () => {
    const s = setup(
      [
        [setTitle('o1', 'Too early'), start('c1', 'Revenue by company'), done(1, 'toolCalls')],
        [done(2)],
      ],
      'candidates',
    );
    const result = await runReply(s.options);
    expect(result).toEqual(expect.objectContaining({ ending: { kind: 'done' }, changes: [] }));
    expect(s.applied).toEqual([]);
    expect(s.events).toEqual([
      { type: 'candidate', title: 'Revenue by company', caption: 'A caption' },
    ]);
    expect(toolResultsAfter(s, 1)).toEqual([
      {
        id: 'o1',
        name: 'text_set',
        content:
          'text_set failed: No candidate is open. Call start_candidate before any chart operation.' +
          REFUSAL_WARNING,
        isError: true,
      },
      {
        id: 'c1',
        name: 'start_candidate',
        content: expect.stringMatching(/^Candidate 1 /),
        isError: false,
      },
    ]);
  });

  it('repeats successful setup across candidates but refuses a repeat within one candidate', async () => {
    const s = setup(
      [
        [
          start('c1', 'One'),
          call('type1', 'chartType_choose', { type: 'grouped-column' }),
          setTitle('title1', 'Shared title'),
          start('c2', 'Two'),
          call('type2', 'chartType_choose', { type: 'grouped-column' }),
          setTitle('title2', 'Shared title'),
          call('read', 'compute_rows', { transforms: [], columns: ['company'], limit: 1 }),
          call('repeat', 'compute_rows', { transforms: [], columns: ['company'], limit: 1 }),
          done(1, 'toolCalls'),
        ],
        [done(2)],
      ],
      'candidates',
    );
    const built: StudioProject[] = [];
    const onEvent = s.options.onEvent;
    s.options.onEvent = (event) => {
      if (event.type === 'candidate' && event.title === 'Two') built.push(s.options.project());
      onEvent(event);
    };
    const result = await runReply(s.options);
    built.push(s.options.project());
    const changes = [
      { operation: 'chartType.choose', label: 'Change chart type to Grouped column' },
      titleChange('Shared title'),
      { operation: 'chartType.choose', label: 'Change chart type to Grouped column' },
      titleChange('Shared title'),
    ];
    const results: ToolResult[] = [
      {
        id: 'c1',
        name: 'start_candidate',
        content:
          'Candidate 1 of at most 3 started from the chart as it was when the request was sent.',
        isError: false,
      },
      { id: 'type1', name: 'chartType_choose', content: changes[0].label, isError: false },
      { id: 'title1', name: 'text_set', content: changes[1].label, isError: false },
      {
        id: 'c2',
        name: 'start_candidate',
        content:
          'Candidate 2 of at most 3 started from the chart as it was when the request was sent.',
        isError: false,
      },
      { id: 'type2', name: 'chartType_choose', content: changes[2].label, isError: false },
      { id: 'title2', name: 'text_set', content: changes[3].label, isError: false },
      {
        id: 'read',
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
    ];
    expect(result).toEqual({
      ending: { kind: 'done' },
      changes,
      messages: [
        { provider: 'openai', message: { role: 'user', content: 'Show revenue' } },
        native(1),
        { provider: 'openai', message: { role: 'tool', results } },
        native(2),
      ],
    });
    expect(toolResultsAfter(s, 1)).toEqual(results);
    expect(s.applied).toEqual(
      [1, 2].flatMap((candidate) => [
        { candidate, call: { name: 'chartType.choose', input: { type: 'grouped-column' } } },
        { candidate, call: { name: 'text.set', input: { key: 'title', text: 'Shared title' } } },
      ]),
    );
    expect(
      built.map((project) => ({ chartType: project.chartType, chrome: project.spec.chrome })),
    ).toEqual([
      { chartType: 'grouped-column', chrome: { ...base.spec.chrome, title: 'Shared title' } },
      { chartType: 'grouped-column', chrome: { ...base.spec.chrome, title: 'Shared title' } },
    ]);
    // Both candidates start from the same base and receive the exact same setup.
    expect(built[1]).toEqual(built[0]);
    expect(s.events).toEqual([
      { type: 'candidate', title: 'One', caption: 'A caption' },
      { type: 'change', change: changes[0] },
      { type: 'change', change: changes[1] },
      { type: 'candidate', title: 'Two', caption: 'A caption' },
      { type: 'change', change: changes[2] },
      { type: 'change', change: changes[3] },
    ]);
  });

  it('keeps successful start_candidate calls reply-wide', async () => {
    const s = setup(
      [
        [
          start('first', 'Same candidate'),
          setTitle('title', 'Shared title'),
          start('repeat', 'Same candidate'),
          done(1, 'toolCalls'),
        ],
        [done(2)],
      ],
      'candidates',
    );
    const changes = [titleChange('Shared title')];
    const results: ToolResult[] = [
      {
        id: 'first',
        name: 'start_candidate',
        content:
          'Candidate 1 of at most 3 started from the chart as it was when the request was sent.',
        isError: false,
      },
      { id: 'title', name: 'text_set', content: changes[0].label, isError: false },
      {
        id: 'repeat',
        name: 'start_candidate',
        content: `start_candidate failed: You already made that exact call in this reply. Make a different change or finish.${REFUSAL_WARNING}`,
        isError: true,
      },
    ];
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      changes,
      messages: [
        { provider: 'openai', message: { role: 'user', content: 'Show revenue' } },
        native(1),
        { provider: 'openai', message: { role: 'tool', results } },
        native(2),
      ],
    });
    expect(toolResultsAfter(s, 1)).toEqual(results);
    expect(s.options.project()).toEqual({
      ...base,
      spec: { ...base.spec, chrome: { ...base.spec.chrome, title: 'Shared title' } },
    });
    expect(s.events).toEqual([
      { type: 'candidate', title: 'Same candidate', caption: 'A caption' },
      { type: 'change', change: changes[0] },
    ]);
    expect(s.applied).toEqual([
      { candidate: 1, call: { name: 'text.set', input: { key: 'title', text: 'Shared title' } } },
    ]);
  });

  it('refuses a fourth candidate and keeps building on the third', async () => {
    const s = setup(
      [
        [
          start('c1', 'One'),
          start('c2', 'Two'),
          start('c3', 'Three'),
          start('c4', 'Four'),
          setTitle('o1', 'Still three'),
          done(1, 'toolCalls'),
        ],
        [done(2)],
      ],
      'candidates',
    );
    expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
    expect(s.events).toEqual([
      { type: 'candidate', title: 'One', caption: 'A caption' },
      { type: 'candidate', title: 'Two', caption: 'A caption' },
      { type: 'candidate', title: 'Three', caption: 'A caption' },
      { type: 'change', change: titleChange('Still three') },
    ]);
    expect(s.applied).toEqual([
      { candidate: 3, call: { name: 'text.set', input: { key: 'title', text: 'Still three' } } },
    ]);
    expect(toolResultsAfter(s, 1)[3]).toEqual({
      id: 'c4',
      name: 'start_candidate',
      content:
        'start_candidate failed: This request already has 3 candidates, the most it can show. Finish without starting another.' +
        REFUSAL_WARNING,
      isError: true,
    });
  });

  it.each([
    [
      { title: '', caption: 'Compares' },
      `start_candidate failed: “title” must be 1 to 80 characters; it has 0.${REFUSAL_WARNING}`,
    ],
    [
      { title: 'Revenue was 9999', caption: 'Compares' },
      expect.stringMatching(/^start_candidate failed: .*9999/),
    ],
  ])('answers start_candidate %j with the refusal and opens no candidate', async (input, content) => {
    const s = setup(
      [[call('c1', 'start_candidate', input), done(1, 'toolCalls')], [done(2)]],
      'candidates',
    );
    expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
    expect(s.events).toEqual([]);
    expect(toolResultsAfter(s, 1)).toEqual([
      { id: 'c1', name: 'start_candidate', content, isError: true },
    ]);
  });

  it('ends with the toolCalls limit after the sixtieth call', async () => {
    const titles = Array.from({ length: 60 }, (_, index) => `Title ${word(index)}`);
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
    expect(result.changes).toEqual(titles.slice(0, 59).map(titleChange));
  });

  it('finishes three charts built one call per round, seven rounds each', async () => {
    const charts = ['Revenue by company', 'Revenue trend', 'Revenue share'];
    const turns = charts.flatMap((title, chart) =>
      Array.from({ length: 7 }, (_, step) => [
        step === 0
          ? start(`c${chart}`, title)
          : setTitle(`o${chart}-${step}`, `Chart ${word(chart)} step ${word(step)}`),
        done(chart * 7 + step + 1, 'toolCalls'),
      ]),
    );
    const s = setup([...turns, [done(22)]], 'candidates');
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'done' });
    expect(s.client.requests).toHaveLength(22);
    expect(result.changes).toEqual(
      charts.flatMap((_, chart) =>
        Array.from({ length: 6 }, (_, step) =>
          titleChange(`Chart ${word(chart)} step ${word(step + 1)}`),
        ),
      ),
    );
  });

  it('ends with the turns limit on the twenty-fourth tool turn', async () => {
    const turns = Array.from({ length: 24 }, (_, index) => [
      index === 0
        ? start('c1', 'Revenue by company')
        : setTitle(`o${index}`, `Turn ${word(index)}`),
      done(index + 1, 'toolCalls'),
    ]);
    const s = setup(turns, 'candidates');
    const result = await runReply(s.options);
    expect(result.ending).toEqual({ kind: 'limit', which: 'turns' });
    expect(s.client.requests).toHaveLength(24);
    expect(result.changes).toEqual(
      Array.from({ length: 23 }, (_, index) => titleChange(`Turn ${word(index + 1)}`)),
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
