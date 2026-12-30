/** Exercises candidates while a run is active or ends: picking mid-run, Stop, dropped candidates, replaced records and ending copy. */

import lengthRecording from '@openstudio/assistant/test/recordings/openai/length.json';
import setTitleRecording from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import type { RecordedExchange } from '@openstudio/assistant/test/sse';
import { describe, expect, it } from 'vitest';
import { assistantChart } from '../test/assistant-projects';
import {
  applied,
  CANDIDATES,
  connectedSession,
  editorHarness,
  expectedItems,
  FIRST_CALLS,
  REQUEST,
  SECOND_CALLS,
  stubProvider,
  suggested,
  THIRD_CALLS,
  TURN_1,
  TURN_2,
  TURN_3,
} from './assistant-candidates.test-support';
import { createCandidateBuilder } from './candidate-builder';

/** A documented-format OpenAI chat turn that calls `calls` in order, like the recordings. */
function toolTurn(calls: [id: string, name: string, args: unknown][]): RecordedExchange {
  const chunk = (choice: unknown) => ({
    frame: `data: ${JSON.stringify({
      id: 'chatcmpl-inline',
      object: 'chat.completion.chunk',
      created: 1796140900,
      model: 'gpt-6.1-sol',
      choices: [choice],
    })}\n\n`,
  });
  return {
    url: 'https://api.openai.com/v1/chat/completions',
    status: 200,
    request: { model: 'gpt-6.1-sol', stream: true },
    headers: { 'content-type': 'application/json' },
    events: [
      ...calls.map(([id, name, args], index) =>
        chunk({
          index: 0,
          delta: {
            ...(index === 0 ? { role: 'assistant', content: null } : {}),
            tool_calls: [
              { index, id, type: 'function', function: { name, arguments: JSON.stringify(args) } },
            ],
          },
          finish_reason: null,
        }),
      ),
      chunk({ index: 0, delta: {}, finish_reason: 'tool_calls' }),
      { frame: 'data: [DONE]\n\n' },
    ],
  };
}

it('An aborted candidate builder ignores late opens and pending edits', async () => {
  const initial = assistantChart();
  const controller = new AbortController();
  const builder = createCandidateBuilder(initial, () => {}, controller.signal);
  builder.open(CANDIDATES[0].title, CANDIDATES[0].caption);
  for (const call of FIRST_CALLS) await builder.apply(call);
  builder.open(CANDIDATES[1].title, CANDIDATES[1].caption);
  await builder.apply(SECOND_CALLS[0]);
  const pending = builder.apply(SECOND_CALLS[1]);
  controller.abort();
  expect(await pending).toEqual({ ok: false, message: 'Stopped.' });
  builder.open(CANDIDATES[2].title, CANDIDATES[2].caption);
  expect(await builder.apply(THIRD_CALLS[0])).toEqual({ ok: false, message: 'Stopped.' });
  expect(builder.project()).toEqual(applied(initial, [SECOND_CALLS[0]]));
  builder.finish();
  expect(builder.finished()).toEqual(expectedItems(initial, [0]));
  expect(builder.project()).toEqual(initial);
});

describe('assistant candidates', () => {
  it('picks a finished candidate during a run and ignores its late response', async () => {
    const gate = Promise.withResolvers<void>();
    let lateResponseReturned = false;
    const provider = stubProvider([
      TURN_1,
      {
        after: gate.promise.then(() => {
          lateResponseReturned = true;
        }),
        exchange: TURN_2,
      },
      setTitleRecording.exchanges[0],
      'hold',
    ]);
    const initial = assistantChart();
    const harness = editorHarness(initial);
    const session = await connectedSession(harness);

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    expect(session.view().candidates?.items).toEqual(expectedItems(initial, [0]));
    const picked = session.view().candidates?.items[0];
    expect(session.pickCandidate(0)).toBe(true);
    expect(session.view().running).toBe(false);
    expect(session.view().candidates).toBeUndefined();
    expect(harness.state().history).toEqual({
      past: [{ project: initial, label: 'Assistant: Revenue by company' }],
      present: picked?.project,
      future: [],
    });
    expect(provider.chatBodies.map((body) => body.messages.at(-1)?.role)).toEqual(['user', 'tool']);
    // A provider that settles only after the pick must not overwrite a new reply's state.
    session.send('Update the title');
    await expect
      .poll(() => provider.chatBodies.map((body) => body.messages.at(-1)?.role))
      .toEqual(['user', 'tool', 'user', 'tool']);
    expect(session.view().running).toBe(true);
    gate.resolve();
    await expect.poll(() => lateResponseReturned).toBe(true);
    expect(session.view().running).toBe(true);
    session.stop();
    await expect.poll(() => session.view().running).toBe(false);
    expect(harness.state().history).toEqual({
      past: [
        { project: initial, label: 'Assistant: Revenue by company' },
        { project: picked?.project, label: 'Assistant: Set the title to “Assistant title”' },
      ],
      present: applied(applied(initial, FIRST_CALLS), [
        { name: 'text.set', input: { key: 'title', text: 'Assistant title' } },
      ]),
      future: [],
    });
    expect(session.view().candidates).toBeUndefined();
    expect(provider.chatBodies.map((body) => body.messages.at(-1)?.role)).toEqual([
      'user',
      'tool',
      'user',
      'tool',
    ]);
  });

  it('drops a candidate that Stop interrupts before any of its calls ran', async () => {
    const provider = stubProvider([
      toolTurn([
        [
          'c1',
          'start_candidate',
          { title: 'Revenue trend', caption: 'Shows the change over time' },
        ],
        ['o1', 'text_set', { key: 'title', text: 'Revenue trend' }],
        ['o2', 'text_set', { key: 'subtitle', text: 'Each company over time' }],
        ['c2', 'start_candidate', { title: 'Revenue by firm', caption: 'Names each firm' }],
      ]),
    ]);
    const initial = assistantChart();
    const session = await connectedSession(editorHarness(initial));

    session.suggestCharts(REQUEST);
    await expect.poll(() => provider.held()).toBe(true);
    session.stop();
    await expect.poll(() => session.view().running).toBe(false);

    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial, [1]),
      running: false,
      usage: { inputTokens: 0, outputTokens: 0, missingRounds: 1, rounds: 1, pricedRounds: 0 },
    });
  });

  it('never keeps a candidate that no call changed', async () => {
    stubProvider([
      toolTurn([
        ['c1', 'start_candidate', { title: 'Empty', caption: 'Nothing here' }],
        [
          'c2',
          'start_candidate',
          { title: 'Revenue trend', caption: 'Shows the change over time' },
        ],
        ['o1', 'text_set', { key: 'title', text: 'Revenue trend' }],
        ['o2', 'text_set', { key: 'subtitle', text: 'Each company over time' }],
      ]),
      TURN_3,
    ]);
    const initial = assistantChart();
    const session = await connectedSession(editorHarness(initial));
    await suggested(session);
    expect(session.view().candidates).toEqual({
      request: REQUEST,
      items: expectedItems(initial, [1]),
      running: false,
      usage: {
        inputTokens: 480,
        outputTokens: 6,
        costUsd: 0.0005,
        missingRounds: 1,
        rounds: 2,
        pricedRounds: 1,
      },
    });
  });

  it('forgets the candidates when the chart record is replaced', async () => {
    stubProvider([TURN_1, TURN_2, TURN_3]);
    const session = await connectedSession(editorHarness(assistantChart()));
    await suggested(session);
    expect(session.view().candidates?.items).toHaveLength(3);
    session.replaceRecord(null);
    expect(session.view().candidates).toBeUndefined();
  });

  const LIMIT_COPY =
    'The assistant reached its limit before finishing. Only the charts it finished are shown.';

  const FAILED_COPY = "Couldn't suggest charts";

  const opening: [string, string, unknown] = [
    'c1',
    'start_candidate',
    { title: 'Revenue', caption: 'Compares' },
  ];

  it.each([
    ['the length limit', [toolTurn([opening]), lengthRecording.exchanges[0]], LIMIT_COPY],
    [
      'a start_candidate returning the same refusal twice',
      [
        toolTurn([
          ['c1', 'start_candidate', { title: '', caption: 'Compares' }],
          ['c2', 'start_candidate', { title: '', caption: 'Changed caption' }],
        ]),
      ],
      FAILED_COPY,
    ],
    [
      'operations returning the same refusal in two rounds before any candidate',
      [
        toolTurn([['o1', 'text_set', { key: 'title', text: 'Early' }]]),
        toolTurn([['o2', 'text_set', { key: 'title', text: 'Early again' }]]),
      ],
      FAILED_COPY,
    ],
    [
      'an operation returning the same refusal twice',
      [
        toolTurn([
          opening,
          ['o1', 'data_renameColumn', { column: 'nope', name: 'Other' }],
          ['o2', 'data_renameColumn', { column: 'nope', name: 'Another name' }],
        ]),
      ],
      FAILED_COPY,
    ],
  ] as const)(
    'ends a suggestion on %s with its own copy and no candidates',
    async (_name, steps, error) => {
      stubProvider(steps);
      const session = await connectedSession(editorHarness(assistantChart()));
      await suggested(session);
      expect(session.view().candidates).toEqual({
        request: REQUEST,
        items: [],
        running: false,
        usage:
          error === FAILED_COPY
            ? {
                inputTokens: 0,
                outputTokens: 0,
                missingRounds: steps.length,
                rounds: steps.length,
                pricedRounds: 0,
              }
            : { inputTokens: 52, outputTokens: 16, missingRounds: 1, rounds: 2, pricedRounds: 0 },
        error,
        ...(error === FAILED_COPY
          ? {
              body: 'Your chart is unchanged.',
              detail: _name.startsWith('a start_candidate')
                ? '“title” must be 1 to 80 characters; it has 0.'
                : _name.startsWith('operations')
                  ? 'No candidate is open. Call start_candidate before any chart operation.'
                  : '“nope” is not in the table. Choose a column in the table to edit.',
              tone: 'danger',
              retry: 'tryAgain',
            }
          : { tone: 'warning' }),
      });
    },
  );
});
