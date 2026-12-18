/** `runReply` tool call and turn limits. */
import { describe, expect, it } from 'vitest';
import { REPLY_LIMITS, runReply } from './loop';
import {
  call,
  done,
  expectRequests,
  history,
  native,
  request,
  setup,
  user,
} from './loop.test-support';
import type { NativeMessage, TurnEvent } from './model-client';

// Letters, not numbers: the honest-figure check refuses digits the data doesn't hold.
const letters = (index: number): string =>
  (index >= 26 ? letters(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));

const titleEdits = (count: number) => {
  const titles = Array.from({ length: count }, (_, i) => `Title ${letters(i)}`);
  const calls = titles.map((text, i) => call(String(i), 'text_set', { key: 'title', text }));
  const changes = titles.map((text) => ({
    operation: 'text.set',
    label: `Set the title to “${text}”`,
  }));
  return { titles, calls, changes };
};

const suggestionTurns = (count: number): TurnEvent[][] =>
  Array.from({ length: count }, (_, i) => [
    call(String(i), 'suggest_text', { field: 'title', options: [`Annual revenue ${letters(i)}`] }),
    done(i + 1, 'toolCalls'),
  ]);

const suggestionEvents = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    type: 'suggestions',
    field: 'title',
    options: [`Annual revenue ${letters(i)}`],
  }));

describe('assistant reply loop', () => {
  it('uses one backstop of 600 calls, 200 turns and the shared output ceiling', () => {
    expect(REPLY_LIMITS).toEqual({ toolCalls: 600, turns: 200, maxTokens: 65536 });
  });

  it('does not apply the six hundred and first call', async () => {
    const { titles, calls, changes } = titleEdits(601);
    const s = setup([[...calls, done(1, 'toolCalls')]]);
    const before = structuredClone(s.options.project());
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'limit', which: 'toolCalls' },
      messages: history,
      changes: changes.slice(0, 600),
    });
    expect(s.options.project()).toEqual({
      ...before,
      spec: { ...before.spec, chrome: { ...before.spec.chrome, title: titles[599] } },
    });
    expect(s.events).toEqual(changes.slice(0, 600).map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it('does not request a two hundred and first turn', async () => {
    const s = setup(suggestionTurns(200));
    const result = await runReply(s.options);
    const messages: NativeMessage[] = [...history, user];
    const requests = [];
    for (let i = 0; i < 200; i++) {
      requests.push(request([...messages]));
      messages.push(native(i + 1));
      if (i < 199) {
        const toolMessage = s.client.requests[i + 1].messages.at(-1);
        expect(toolMessage).toEqual({
          provider: 'openai',
          message: {
            role: 'tool',
            results: [
              { id: String(i), name: 'suggest_text', content: expect.any(String), isError: false },
            ],
          },
        });
        if (!toolMessage) throw new Error('Missing tool result');
        messages.push(toolMessage);
      }
    }
    expect(result).toEqual({
      ending: { kind: 'limit', which: 'turns' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual(suggestionEvents(200));
    expectRequests(s.client.requests, requests);
  });

  it('finishes on the two hundredth turn after 199 tool turns', async () => {
    const s = setup([...suggestionTurns(199), [done(200)]]);
    const result = await runReply(s.options);
    const messages: NativeMessage[] = [...history, user];
    const requests = [];
    for (let i = 0; i < 199; i++) {
      requests.push(request([...messages]));
      const reply = s.client.requests[i + 1].messages.at(-1);
      expect(reply).toEqual({
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            { id: String(i), name: 'suggest_text', content: expect.any(String), isError: false },
          ],
        },
      });
      if (!reply) throw new Error('Missing tool result');
      messages.push(native(i + 1), reply);
    }
    requests.push(request([...messages]));
    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...messages, native(200)],
      changes: [],
    });
    expect(s.events).toEqual(suggestionEvents(199));
    expectRequests(s.client.requests, requests);
  });

  it.each([
    ['250 edits over 25 rounds finish', 250, false],
    ['600 calls over 60 rounds finish at the limit', 600, false],
    ['601 calls across turns stop at 600', 601, true],
  ] as const)('%s', async (_name, count, limited) => {
    const { titles, calls, changes: allChanges } = titleEdits(count);
    const rounds: TurnEvent[][] = [];
    for (let i = 0; i < calls.length; i += 10) rounds.push(calls.slice(i, i + 10));
    const s = setup([
      ...rounds.map((round, i) => [...round, done(i + 1, 'toolCalls')]),
      ...(limited ? [] : [[done(rounds.length + 1)]]),
    ]);
    const before = structuredClone(s.options.project());
    const changes = allChanges.slice(0, 600);
    const result = await runReply(s.options);
    const messages = [...history, user];
    const requests = [];
    for (let i = 0; i < rounds.length; i++) {
      requests.push(request([...messages]));
      messages.push(native(i + 1));
      if (limited && i === rounds.length - 1) break;
      messages.push({
        provider: 'openai',
        message: {
          role: 'tool',
          results: rounds[i].map((_event, j) => ({
            id: String(i * 10 + j),
            name: 'text_set',
            content: changes[i * 10 + j].label,
            isError: false,
          })),
        },
      });
    }
    if (!limited) {
      requests.push(request([...messages]));
      messages.push(native(rounds.length + 1));
    }
    expect(result).toEqual({
      ending: limited ? { kind: 'limit', which: 'toolCalls' } : { kind: 'done' },
      messages: limited ? history : messages,
      changes,
    });
    expect(s.options.project()).toEqual({
      ...before,
      spec: {
        ...before.spec,
        chrome: { ...before.spec.chrome, title: titles[Math.min(count, 600) - 1] },
      },
    });
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, requests);
  });
});
