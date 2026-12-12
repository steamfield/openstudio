/** `runReply` refusal accounting: identical and mixed refusals per tool, and when a reply ends failed. */
import { describe, expect, it } from 'vitest';
import { scriptedClient } from '../test/scripted-client';
import { runReply } from './loop';
import {
  call,
  done,
  expectRequests,
  history,
  native,
  REFUSAL_WARNING,
  request,
  setup,
  setupCheck,
  toolContent,
  user,
} from './loop.test-support';
import type { NativeMessage } from './model-client';

describe('assistant reply loop', () => {
  it('ends on the second identical schema refusal without treating a refusal as a successful call', async () => {
    const invalid = { key: 'headline', text: 'x' };
    const s = setup([
      [call('a', 'text_set', invalid), done(1, 'toolCalls')],
      [call('b', 'text_set', invalid), done(2, 'toolCalls')],
      [call('c', 'text_set', invalid), done(3, 'toolCalls')],
    ]);
    const message =
      '“key” must be one of title, subtitle, source, byline, footer; received "headline".';
    const toolMessage = (id: string): NativeMessage => ({
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id,
            name: 'text_set',
            content: `text_set failed: ${message}${REFUSAL_WARNING}`,
            isError: true,
          },
        ],
      },
    });
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'failed', operation: 'text_set', message },
      messages: history,
      changes: [],
    });
    expect(s.events).toEqual([]);
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), toolMessage('a')]),
    ]);
    expect(toolContent(s.client.requests[1].messages[3])).toEqual(
      expect.stringContaining('text_set'),
    );
  });

  it('refuses identical suggestions across rounds on unchanged state and ends on the second refusal', async () => {
    const input = { field: 'title', options: ['Annual revenue'] };
    const s = setup([
      [call('a', 'suggest_text', input), done(1, 'toolCalls')],
      [
        call('b', 'suggest_text', { options: ['Annual revenue'], field: 'title' }),
        done(2, 'toolCalls'),
      ],
      [call('c', 'suggest_text', input), done(3, 'toolCalls')],
      [done(4)],
    ]);
    const before = structuredClone(s.options.project());
    const message =
      'You already made that exact call in this reply. Make a different change or finish.';
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'failed', operation: 'suggest_text', message },
      messages: history,
      changes: [],
    });
    expect(s.options.project()).toEqual(before);
    expect(s.client.requests.map((sent) => sent.messages.at(-1))).toEqual([
      user,
      {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: 'a',
              name: 'suggest_text',
              content: 'Suggestions shown to the author.',
              isError: false,
            },
          ],
        },
      },
      {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: 'b',
              name: 'suggest_text',
              content: `suggest_text failed: ${message}${REFUSAL_WARNING}`,
              isError: true,
            },
          ],
        },
      },
    ]);
    expect(s.events).toEqual([
      { type: 'suggestions', field: 'title', options: ['Annual revenue'] },
    ]);
  });

  it('executes different inputs and tool names, and forgets repeats between replies', async () => {
    const s = setup([
      [
        call('a', 'text_set', { key: 'title', text: 'Annual revenue' }),
        call('b', 'text_set', { text: 'Revenue trend', key: 'title' }),
        call('c', 'text_setAltText', { key: 'title', text: 'Revenue trend' }),
        done(1, 'toolCalls'),
      ],
      [done(2)],
    ]);
    const before = structuredClone(s.options.project());
    const changes = [
      { operation: 'text.set', label: 'Set the title to “Annual revenue”' },
      { operation: 'text.set', label: 'Set the title to “Revenue trend”' },
      { operation: 'text.setAltText', label: 'Set the alt text' },
    ];
    const first = await runReply(s.options);
    expect(first.ending).toEqual({ kind: 'done' });
    expect(first.changes).toEqual(changes);
    expect(s.options.project()).toEqual({
      ...before,
      spec: {
        ...before.spec,
        chrome: { ...before.spec.chrome, title: 'Revenue trend' },
        a11y: { ...before.spec.a11y, description: 'Revenue trend' },
      },
    });
    const next = scriptedClient([
      [call('a', 'text_set', { key: 'title', text: 'Annual revenue' }), done(1, 'toolCalls')],
      [done(2)],
    ]);
    const second = await runReply({ ...s.options, client: next, messages: first.messages });
    expect(second.ending).toEqual({ kind: 'done' });
    expect(second.changes).toEqual([changes[0]]);
    expect(s.options.project()).toEqual({
      ...before,
      spec: {
        ...before.spec,
        chrome: { ...before.spec.chrome, title: 'Annual revenue' },
        a11y: { ...before.spec.a11y, description: 'Revenue trend' },
      },
    });
  });

  it.each([
    ['allows five different refusals followed by success', 5, false],
    ['ends on six different refusals with the sixth message', 6, true],
  ] as const)('%s', async (_name, count, failed) => {
    const figures = Array.from({ length: count }, (_, i) => 99990 + i);
    const errors = figures.map(
      (figure) =>
        `The figure “${figure}” is not supported. Use a value from the data, or compute it with compute_rows first.`,
    );
    const s = setup([
      ...figures.map((figure, i) => [
        call(String(i), 'text_set', { key: 'title', text: `Revenue ${figure}` }),
        done(i + 1, 'toolCalls'),
      ]),
      [
        call('success', 'text_set', { key: 'title', text: 'Annual revenue' }),
        done(count + 1, 'toolCalls'),
      ],
      [done(count + 2)],
    ]);
    const before = structuredClone(s.options.project());
    const messages = [...history, user];
    const expectedRequests = [];
    for (let i = 0; i < count; i++) {
      expectedRequests.push(request([...messages]));
      if (failed && i === count - 1) break;
      messages.push(native(i + 1), {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: String(i),
              name: 'text_set',
              content: `text_set failed: ${errors[i]}${REFUSAL_WARNING}`,
              isError: true,
            },
          ],
        },
      });
    }
    const changes = [{ operation: 'text.set', label: 'Set the title to “Annual revenue”' }];
    if (!failed) {
      expectedRequests.push(request([...messages]));
      messages.push(native(count + 1), {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [{ id: 'success', name: 'text_set', content: changes[0].label, isError: false }],
        },
      });
      expectedRequests.push(request([...messages]));
      messages.push(native(count + 2));
    }
    expect(await runReply(s.options)).toEqual({
      ending: failed
        ? { kind: 'failed', operation: 'text_set', message: errors[5] }
        : { kind: 'done' },
      messages: failed ? history : messages,
      changes: failed ? [] : changes,
    });
    expect(s.options.project()).toEqual(
      failed
        ? before
        : {
            ...before,
            spec: { ...before.spec, chrome: { ...before.spec.chrome, title: 'Annual revenue' } },
          },
    );
    expect(s.events).toEqual(failed ? [] : changes.map((change) => ({ type: 'change', change })));
    expectRequests(s.client.requests, expectedRequests);
  });

  it('ends on the second identical refusal even when the input changes', async () => {
    const s = setup([
      [call('a', 'text_set', { key: 'invalid', text: 'First attempt' }), done(1, 'toolCalls')],
      [call('b', 'text_set', { key: 'invalid', text: 'Changed attempt' }), done(2, 'toolCalls')],
      [done(3)],
    ]);
    const before = structuredClone(s.options.project());
    const message =
      '“key” must be one of title, subtitle, source, byline, footer; received "invalid".';
    const refusal: NativeMessage = {
      provider: 'openai',
      message: {
        role: 'tool',
        results: [
          {
            id: 'a',
            name: 'text_set',
            content: `text_set failed: ${message}${REFUSAL_WARNING}`,
            isError: true,
          },
        ],
      },
    };
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'failed', operation: 'text_set', message },
      messages: history,
      changes: [],
    });
    expectRequests(s.client.requests, [
      request([...history, user]),
      request([...history, user, native(1), refusal]),
    ]);
    expect(s.options.project()).toEqual(before);
    expect(s.events).toEqual([]);
  });

  it('keeps interleaved refusal counts and messages separate for each tool', async () => {
    const steps = [
      { name: 'text_set', figure: 99990 },
      { name: 'suggest_text', figure: 99991 },
      { name: 'text_set', figure: 99992 },
      { name: 'suggest_text', figure: 99993 },
      { name: 'text_set', figure: 99994 },
      { name: 'suggest_text', figure: 99995 },
      { name: 'text_set', figure: 99994 },
    ];
    const s = setup([
      ...steps.map((step, i) => [
        call(
          String(i),
          step.name,
          step.name === 'text_set'
            ? { key: i === 6 ? 'subtitle' : 'title', text: `Revenue ${step.figure}` }
            : { field: 'title', options: [`Revenue ${step.figure}`] },
        ),
        done(i + 1, 'toolCalls'),
      ]),
      [done(8)],
    ]);
    const before = structuredClone(s.options.project());
    const messages = [...history, user];
    const expectedRequests = [];
    for (const [i, step] of steps.entries()) {
      expectedRequests.push(request([...messages]));
      if (i === 6) break;
      messages.push(native(i + 1), {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: String(i),
              name: step.name,
              content: `${step.name} failed: The figure “${step.figure}” is not supported. Use a value from the data, or compute it with compute_rows first.${REFUSAL_WARNING}`,
              isError: true,
            },
          ],
        },
      });
    }
    expect(await runReply(s.options)).toEqual({
      ending: {
        kind: 'failed',
        operation: 'text_set',
        message:
          'The figure “99994” is not supported. Use a value from the data, or compute it with compute_rows first.',
      },
      messages: history,
      changes: [],
    });
    expectRequests(s.client.requests, expectedRequests);
    expect(s.options.project()).toEqual(before);
    expect(s.events).toEqual([]);
  });

  it('a success resets both the refusal count and the previous refusal message', async () => {
    const steps = [
      { key: 'title', figure: 99990 },
      { key: 'subtitle', figure: 99991 },
      { key: 'title', text: 'Annual revenue' },
      { key: 'footer', figure: 99991 },
      { key: 'subtitle', figure: 99992 },
      { key: 'subtitle', figure: 99993 },
      { key: 'subtitle', figure: 99994 },
    ];
    const s = setup([
      ...steps.map((step, i) => [
        call(String(i), 'text_set', { key: step.key, text: step.text ?? `Revenue ${step.figure}` }),
        done(i + 1, 'toolCalls'),
      ]),
      [done(8)],
    ]);
    const before = structuredClone(s.options.project());
    const change = { operation: 'text.set', label: 'Set the title to “Annual revenue”' };
    const messages = [...history, user];
    const expectedRequests = [];
    for (const [i, step] of steps.entries()) {
      expectedRequests.push(request([...messages]));
      messages.push(native(i + 1), {
        provider: 'openai',
        message: {
          role: 'tool',
          results: [
            {
              id: String(i),
              name: 'text_set',
              content: step.text
                ? change.label
                : `text_set failed: The figure “${step.figure}” is not supported. Use a value from the data, or compute it with compute_rows first.${REFUSAL_WARNING}`,
              isError: !step.text,
            },
          ],
        },
      });
    }
    expectedRequests.push(request([...messages]));
    messages.push(native(8));
    expect(await runReply(s.options)).toEqual({
      ending: { kind: 'done' },
      messages,
      changes: [change],
    });
    expect(s.options.project()).toEqual({
      ...before,
      spec: { ...before.spec, chrome: { ...before.spec.chrome, title: 'Annual revenue' } },
    });
    expect(s.events).toEqual([{ type: 'change', change }]);
    expectRequests(s.client.requests, expectedRequests);
  });

  it('ends failed on repeated refusal messages within one turn', async () => {
    const invalid = { key: 'headline', text: 'x' };
    const s = setupCheck([
      [
        call('a', 'text_set', invalid),
        call('b', 'text_set', invalid),
        call('c', 'text_set', invalid),
        call('d', 'text_set', { key: 'title', text: 'Should not apply' }),
        done(1, 'toolCalls'),
      ],
    ]);
    const applied: string[] = [];
    const apply = s.options.apply;
    s.options.apply = (operation) => {
      applied.push(operation.name);
      return apply(operation);
    };

    const result = await runReply(s.options);

    expect(result).toEqual({
      ending: {
        kind: 'failed',
        operation: 'text_set',
        message:
          '“key” must be one of title, subtitle, source, byline, footer; received "headline".',
      },
      messages: history,
      changes: [],
    });
    expect(applied).toEqual(['text.set', 'text.set']);
    expect(s.events).toEqual([]);
    expect(s.client.requests).toHaveLength(1);
  });
});
