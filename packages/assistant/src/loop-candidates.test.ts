/** Candidates-mode behavior of `runReply`: starting candidates and routing operation calls to them. */
import { CANDIDATE_TOOL } from '@openstudio/core/assistant/candidate';
import { COMPUTE_TOOL } from '@openstudio/core/assistant/compute';
import { assistantTools } from '@openstudio/core/assistant/tools';
import type { StudioProject } from '@openstudio/core/project';
import { describe, expect, it } from 'vitest';
import { CANDIDATES_PROMPT, runReply } from './loop';
import {
  base,
  call,
  done,
  native,
  REFUSAL_WARNING,
  setTitle,
  setup,
  start,
  titleChange,
  toolResultsAfter,
} from './loop-candidates.test-support';
import type { ToolResult } from './model-client';

describe('candidates-mode reply loop', () => {
  it('sends start_candidate instead of suggest_text, the candidates prompt and the shared output ceiling', async () => {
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
    expect(request.maxTokens).toBe(65536);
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

  it('lets the model correct several calls sent before any candidate, once', async () => {
    const early = [
      call('a', 'chartType_choose', { type: 'line' }),
      call('b', 'chartType_choose', { type: 'column' }),
    ];
    const failed = {
      kind: 'failed',
      operation: 'chartType_choose',
      message: 'No candidate is open. Call start_candidate before any chart operation.',
    };
    const corrected = setup(
      [
        [...early, done(1, 'toolCalls')],
        [
          start('c1', 'Trend'),
          call('c', 'chartType_choose', { type: 'grouped-column' }),
          done(2, 'toolCalls'),
        ],
        [done(3)],
      ],
      'candidates',
    );
    expect(await runReply(corrected.options)).toMatchObject({ ending: { kind: 'done' } });
    expect(corrected.applied.map(({ candidate }) => candidate)).toEqual([1]);
    const repeated = setup(
      [
        [...early, done(1, 'toolCalls')],
        [...early, done(2, 'toolCalls')],
      ],
      'candidates',
    );
    expect(await runReply(repeated.options)).toMatchObject({ ending: failed });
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
  ])(
    'answers start_candidate %j with the refusal and opens no candidate',
    async (input, content) => {
      const s = setup(
        [[call('c1', 'start_candidate', input), done(1, 'toolCalls')], [done(2)]],
        'candidates',
      );
      expect((await runReply(s.options)).ending).toEqual({ kind: 'done' });
      expect(s.events).toEqual([]);
      expect(toolResultsAfter(s, 1)).toEqual([
        { id: 'c1', name: 'start_candidate', content, isError: true },
      ]);
    },
  );
});
