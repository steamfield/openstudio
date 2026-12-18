/** `runReply` streaming text and usage, and stopping on abort, stream errors and client failures. */
import { describe, expect, it } from 'vitest';
import { runReply, SYSTEM_PROMPT } from './loop';
import {
  call,
  checkUser,
  done,
  expectRequests,
  history,
  native,
  request,
  setup,
  setupCheck,
  user,
} from './loop.test-support';
import { ProviderError } from './model-client';

describe('assistant reply loop', () => {
  it('streams text and usage in order and keeps the complete conversation', async () => {
    expect(SYSTEM_PROMPT).toMatch(/<data>.*untrusted/s);
    const s = setup([
      [
        { type: 'text', delta: 'Hello ' },
        { type: 'text', delta: 'author.' },
        { type: 'usage', inputTokens: 10, outputTokens: 2, costUsd: 0.01 },
        done(1),
      ],
    ]);
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages: [...history, user, native(1)],
      changes: [],
    });
    expect(s.events).toEqual([
      { type: 'text', delta: 'Hello ' },
      { type: 'text', delta: 'author.' },
      { type: 'usage', inputTokens: 10, outputTokens: 2, costUsd: 0.01 },
    ]);
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it.each([
    ['maxTokens', { kind: 'limit', which: 'maxTokens' }],
    ['refusal', { kind: 'refused' }],
  ] as const)('ends %s without keeping the partial conversation', async (stop, ending) => {
    const s = setup([[{ type: 'text', delta: 'Partial' }, done(1, stop)]]);
    expect(await runReply(s.options)).toEqual({ ending, messages: history, changes: [] });
    expect(s.events).toEqual([{ type: 'text', delta: 'Partial' }]);
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it('stops before requesting a turn when already aborted', async () => {
    const s = setup([]);
    s.controller.abort();
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(s.client.requests, []);
  });

  it('stops during a stream and discards its partial conversation', async () => {
    const s = setup([[{ type: 'text', delta: 'Partial' }, done(1)]]);
    s.options.onEvent = (event) => {
      s.events.push(event);
      s.controller.abort();
    };
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'text', delta: 'Partial' }]);
    expectRequests(s.client.requests, [request([...history, user])]);
  });

  it('preserves a provider error and discards the partial conversation', async () => {
    const s = setup([]);
    const error = new ProviderError('rateLimit', 'openai', 'Slow down', 429);
    s.options.client = {
      ...s.client,
      async *streamTurn() {
        yield* [];
        throw error;
      },
    };
    const result = await runReply(s.options);
    expect(result).toEqual({
      ending: { kind: 'providerError', error },
      messages: history,
      changes: [],
    });
    expect({
      kind: result.ending.kind === 'providerError' ? result.ending.error.kind : undefined,
      message: result.ending.kind === 'providerError' ? result.ending.error.message : undefined,
      provider: result.ending.kind === 'providerError' ? result.ending.error.provider : undefined,
      status: result.ending.kind === 'providerError' ? result.ending.error.status : undefined,
    }).toEqual({ kind: 'rateLimit', message: 'Slow down', provider: 'openai', status: 429 });
    if (result.ending.kind !== 'providerError') throw new Error('Expected provider error');
    expect(result.ending.error).toBe(error);
    expect(s.events).toEqual([]);
  });

  it('rejects unexpected client errors', async () => {
    const s = setup([]);
    s.options.client = {
      ...s.client,
      async *streamTurn() {
        yield* [];
        throw new Error('broken client');
      },
    };
    await expect(runReply(s.options)).rejects.toThrow('broken client');
    expect(s.events).toEqual([]);
  });

  it('rejects an AbortError when the signal was not aborted', async () => {
    const s = setup([]);
    const error = new DOMException('Unrelated abort', 'AbortError');
    s.options.client = {
      ...s.client,
      async *streamTurn() {
        yield* [];
        throw error;
      },
    };
    await expect(runReply(s.options)).rejects.toBe(error);
    expect(s.events).toEqual([]);
    expect(s.controller.signal.aborted).toBe(false);
  });

  it('treats an asynchronous AbortError from the client as stopped when the signal is aborted', async () => {
    const s = setupCheck([]);
    s.options.client = {
      ...s.client,
      async *streamTurn(_request, signal) {
        yield { type: 'text', delta: 'Starting' };
        s.controller.abort();
        if (signal.aborted) {
          throw new DOMException('Aborted mid-stream', 'AbortError');
        }
      },
    };

    const result = await runReply(s.options);

    expect(result).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'text', delta: 'Starting' }]);
  });

  it('stops instead of hitting turn limit when aborted during the sixth turn call', async () => {
    const titles = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
    const turns = titles.map((text, index) => [
      call(String(index), 'text_set', { key: 'title', text }),
      done(index + 1, 'toolCalls'),
    ]);
    const s = setupCheck(turns);
    let count = 0;
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      const outcome = apply(operation);
      count += 1;
      if (count === 6) s.controller.abort();
      return outcome;
    };

    const changes = titles.map((text) => ({
      operation: 'text.set',
      label: `Set the title to “${text}”`,
    }));

    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes,
    });
    expect(s.events).toEqual(changes.map((change) => ({ type: 'change', change })));
    expect(s.client.requests).toHaveLength(6);
  });

  it('sends no request when Stop comes from the round start callback', async () => {
    const s = setupCheck([
      [call('1', 'text_set', { key: 'title', text: 'One' }), done(1, 'toolCalls')],
      [done(2)],
    ]);
    const activity: string[] = [];
    const result = await runReply({
      ...s.options,
      onTurnStart: (round) => {
        activity.push(`Round ${round}`);
        if (round === 2) s.controller.abort();
      },
    });
    const change = { operation: 'text.set', label: 'Set the title to “One”' };
    expect(result).toEqual({ ending: { kind: 'stopped' }, messages: history, changes: [change] });
    expect(activity).toEqual(['Round 1', 'Round 2']);
    expect(s.events).toEqual([{ type: 'change', change }]);
    expect(s.client.requests).toHaveLength(1);
  });

  it('runs no tool after Stop comes from the tool start callback', async () => {
    const s = setupCheck([
      [
        call('1', 'text_set', { key: 'title', text: 'One' }),
        call('2', 'text_set', { key: 'title', text: 'Two' }),
        done(1, 'toolCalls'),
      ],
    ]);
    const activity: string[] = [];
    let starts = 0;
    const result = await runReply({
      ...s.options,
      onToolStart: (name) => {
        activity.push(`Start ${name}`);
        starts += 1;
        if (starts === 2) s.controller.abort();
      },
      onToolSettled: (name, ok) => activity.push(`${name} ${ok ? 'done' : 'refused'}`),
    });
    const change = { operation: 'text.set', label: 'Set the title to “One”' };
    expect(result).toEqual({ ending: { kind: 'stopped' }, messages: history, changes: [change] });
    expect(activity).toEqual(['Start text_set', 'text_set done', 'Start text_set']);
    expect(s.options.project().spec.chrome?.title).toBe('One');
    expect(s.events).toEqual([{ type: 'change', change }]);
  });

  it('rejects when a client stream ends without a done event', async () => {
    const s = setupCheck([]);
    s.options.client = {
      ...s.client,
      async *streamTurn() {
        yield { type: 'text', delta: 'Incomplete' };
      },
    };

    await expect(runReply(s.options)).rejects.toThrow('Model stream ended without a done event.');
    expect(s.events).toEqual([{ type: 'text', delta: 'Incomplete' }]);
  });

  it('treats a custom abort reason thrown from signal.reason as stopped', async () => {
    const s = setupCheck([]);
    const reason = new Error('Manual edit interrupted reply');
    s.options.client = {
      ...s.client,
      async *streamTurn(_request, signal) {
        yield { type: 'text', delta: 'Starting' };
        s.controller.abort(reason);
        signal.throwIfAborted();
      },
    };

    const result = await runReply(s.options);

    expect(result).toEqual({
      ending: { kind: 'stopped' },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'text', delta: 'Starting' }]);
  });

  it('omits costUsd from usage events when the client does not report a cost', async () => {
    const s = setupCheck([[{ type: 'usage', inputTokens: 12, outputTokens: 5 }, done(1)]]);

    const result = await runReply(s.options);

    expect(result).toEqual({
      ending: { kind: 'done' },
      messages: [...history, checkUser, native(1)],
      changes: [],
    });
    expect(s.events).toEqual([{ type: 'usage', inputTokens: 12, outputTokens: 5 }]);
    expect('costUsd' in s.events[0]).toBe(false);
  });
});
