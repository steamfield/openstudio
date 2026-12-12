/** `runReply` tool call and turn limits. */
import { describe, expect, it } from 'vitest';
import { runReply } from './loop';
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
import type { NativeMessage } from './model-client';

describe('assistant reply loop', () => {
  it('does not apply the forty-first call', async () => {
    const titles = Array.from({ length: 41 }, (_, i) => `Title ${String.fromCharCode(65 + i)}`);
    const calls = titles.map((text, index) =>
      call(String(index), 'text_set', { key: 'title', text }),
    );
    const s = setup([[...calls, done(1, 'toolCalls')]]);
    const changes = titles
      .slice(0, 40)
      .map((text) => ({ operation: 'text.set', label: `Set the title to “${text}”` }));
    const before = structuredClone(s.options.project());
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'limit', which: 'toolCalls' },
      messages: history,
      changes,
    });
    expect(s.options.project()).toEqual({
      ...before,
      spec: { ...before.spec, chrome: { ...before.spec.chrome, title: titles[39] } },
    });
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it('does not request a twenty-first turn', async () => {
    const turns = Array.from({ length: 20 }, (_, i) => [
      call(String(i), 'suggest_text', {
        field: 'title',
        options: [`Annual revenue ${String.fromCharCode(65 + i)}`],
      }),
      done(i + 1, 'toolCalls'),
    ]);
    const s = setup(turns);
    const result = await runReply(s.options);
    const messages: NativeMessage[] = [...history, user];
    const requests = [];
    for (let i = 0; i < 20; i++) {
      requests.push(request([...messages]));
      messages.push(native(i + 1));
      if (i < 19) {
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
    expect(s.events).toEqual(
      Array.from({ length: 20 }, (_, i) => ({
        type: 'suggestions',
        field: 'title',
        options: [`Annual revenue ${String.fromCharCode(65 + i)}`],
      })),
    );
    expectRequests(s.client.requests, requests);
  });

  it('finishes on the twentieth turn after nineteen tool turns', async () => {
    const turns = Array.from({ length: 19 }, (_, i) => [
      call(String(i), 'suggest_text', {
        field: 'title',
        options: [`Annual revenue ${String.fromCharCode(65 + i)}`],
      }),
      done(i + 1, 'toolCalls'),
    ]);
    const s = setup([...turns, [done(20)]]);
    const result = await runReply(s.options);
    const messages: NativeMessage[] = [...history, user];
    const requests = [];
    for (let i = 0; i < 19; i++) {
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
      messages: [...messages, native(20)],
      changes: [],
    });
    expect(s.events).toEqual(
      Array.from({ length: 19 }, (_, i) => ({
        type: 'suggestions',
        field: 'title',
        options: [`Annual revenue ${String.fromCharCode(65 + i)}`],
      })),
    );
    expectRequests(s.client.requests, requests);
  });

  it.each([
    ['25 distinct edits over several rounds finish', 25, false],
    ['40 calls finish at the limit', 40, false],
    ['41 calls across turns stop at 40', 41, true],
  ] as const)('%s', async (_name, count, limited) => {
    const titles = Array.from({ length: count }, (_, i) => `Title ${String.fromCharCode(65 + i)}`);
    const calls = titles.map((text, i) => call(String(i), 'text_set', { key: 'title', text }));
    const rounds = [calls.slice(0, 10), calls.slice(10, 20), calls.slice(20)];
    const s = setup([
      ...rounds.map((round, i) => [...round, done(i + 1, 'toolCalls')]),
      ...(limited ? [] : [[done(4)]]),
    ]);
    const before = structuredClone(s.options.project());
    const changes = titles.slice(0, 40).map((text) => ({
      operation: 'text.set',
      label: `Set the title to “${text}”`,
    }));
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
      messages.push(native(4));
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
        chrome: { ...before.spec.chrome, title: titles[Math.min(count, 40) - 1] },
      },
    });
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, requests);
  });
});
