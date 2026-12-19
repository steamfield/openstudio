import { expect, it } from 'vitest';
import {
  addDivider,
  addReplyChange,
  addRequest,
  appendReplyText,
  emptyTranscript,
  endReply,
  startReply,
  type Transcript,
  type TranscriptEntry,
} from './transcript';

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

const request = { role: 'you', id: 'u', text: 'Make a chart', context: 'series:Amazon' } as const;
const running: Extract<TranscriptEntry, { role: 'assistant' }> = {
  role: 'assistant',
  id: 'a',
  text: '',
  changes: [],
  status: 'running',
};
const title = { label: 'Set title', operation: 'text.set', ref: 'chrome:title' } as const;
const source = { label: 'Set source', operation: 'text.set', ref: 'chrome:source' } as const;

it('starts with an empty transcript', () => {
  expect(emptyTranscript()).toEqual({ entries: [] });
});

it('appends a request and its context without mutating the transcript', () => {
  const input: Transcript = freezeDeep({
    entries: [{ role: 'divider', id: 'd', text: 'Earlier' }],
  });
  expect(addRequest(input, 'u', 'Make a chart', 'series:Amazon')).toEqual({
    entries: [{ role: 'divider', id: 'd', text: 'Earlier' }, request],
  });
  expect(input).toEqual({ entries: [{ role: 'divider', id: 'd', text: 'Earlier' }] });
});

it('starts a running reply without mutating the transcript', () => {
  const input: Transcript = freezeDeep({ entries: [request] });
  expect(startReply(input, 'a')).toEqual({ entries: [request, running] });
  expect(input).toEqual({ entries: [request] });
});

it.each([
  { before: '', delta: 'Hello', after: 'Hello' },
  { before: 'Hello', delta: ' world', after: 'Hello world' },
])('appends reply text after $before without mutation', ({ before, delta, after }) => {
  const input: Transcript = freezeDeep({ entries: [request, { ...running, text: before }] });
  expect(appendReplyText(input, 'a', delta)).toEqual({
    entries: [request, { ...running, text: after }],
  });
  expect(input).toEqual({ entries: [request, { ...running, text: before }] });
});

it.each([
  { before: [], change: title, after: [title] },
  { before: [title], change: source, after: [title, source] },
])(
  'appends an ordered change with operation and ref without mutation',
  ({ before, change, after }) => {
    const input: Transcript = freezeDeep({ entries: [request, { ...running, changes: before }] });
    expect(addReplyChange(input, 'a', change)).toEqual({
      entries: [request, { ...running, changes: after }],
    });
    expect(input).toEqual({ entries: [request, { ...running, changes: before }] });
  },
);

it.each(['done', 'stopped', 'failed'] as const)(
  'ends a reply as %s without mutating its input',
  (status) => {
    const input: Transcript = freezeDeep({
      entries: [request, { ...running, text: 'partial', changes: [title] }],
    });
    const error = status === 'failed' ? 'Provider failed' : undefined;
    expect(endReply(input, 'a', status, error)).toEqual({
      entries: [
        request,
        {
          ...running,
          text: 'partial',
          changes: [title],
          status,
          ...(error === undefined ? {} : { error }),
        },
      ],
    });
    expect(input).toEqual({
      entries: [request, { ...running, text: 'partial', changes: [title] }],
    });
  },
);

it("keeps a failed ending's detail and retry flag until a later ending replaces them", () => {
  const input: Transcript = { entries: [request, running] };
  const failed = endReply(input, 'a', 'failed', 'It couldn’t finish.', {
    detail: '“limit” must be a positive integer.',
    retryable: true,
  });
  expect(failed).toEqual({
    entries: [
      request,
      {
        ...running,
        status: 'failed',
        error: 'It couldn’t finish.',
        detail: '“limit” must be a positive integer.',
        retryable: true,
      },
    ],
  });
  expect(endReply(failed, 'a', 'done')).toEqual({
    entries: [request, { ...running, status: 'done' }],
  });
  expect(endReply(input, 'a', 'refused', 'Declined.', { retryable: false })).toEqual({
    entries: [request, { ...running, status: 'refused', error: 'Declined.' }],
  });
});

it('appends a provider and model divider without mutating its input', () => {
  const input: Transcript = freezeDeep({ entries: [request] });
  expect(addDivider(input, 'd', 'OpenAI · model')).toEqual({
    entries: [request, { role: 'divider', id: 'd', text: 'OpenAI · model' }],
  });
  expect(input).toEqual({ entries: [request] });
});
