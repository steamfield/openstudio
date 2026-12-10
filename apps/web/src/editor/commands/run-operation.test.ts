/** Sentence boundaries in refusal messages, shared by single and batch edits. */
import { expect, test } from 'vitest';
import { operationFailureNotice, splitNoticeMessage } from './run-operation';

test.each([
  [
    'Rate is in the chart. Remove it first.',
    { message: 'Rate is in the chart.', body: 'Remove it first.' },
  ],
  [
    '“8.1*” is not a number. Read Rate as text.',
    { message: '“8.1*” is not a number.', body: 'Read Rate as text.' },
  ],
  [
    '“A. B” is reserved. Choose another heading.',
    { message: '“A. B” is reserved.', body: 'Choose another heading.' },
  ],
  [
    '"A. B" is reserved. Choose another heading.',
    { message: '"A. B" is reserved.', body: 'Choose another heading.' },
  ],
  [
    "'A. B' is reserved. Choose another heading.",
    { message: "'A. B' is reserved.", body: 'Choose another heading.' },
  ],
  [
    'Use numbers like 1,234.5. Correct the value. Then try again.',
    { message: 'Use numbers like 1,234.5.', body: 'Correct the value. Then try again.' },
  ],
  [
    "That change didn't work. Your chart is unchanged.",
    { message: "That change didn't work.", body: 'Your chart is unchanged.' },
  ],
  ['Try again?', { message: 'Try again?' }],
  ['Keep one row.', { message: 'Keep one row.' }],
  ['', { message: '' }],
])('splits the notice %j', (message, expected) => {
  expect(splitNoticeMessage(message)).toEqual(expected);
});

test('An invalid result keeps validation details out of its title', () => {
  expect(
    operationFailureNotice({
      ok: false,
      reason: 'invalid',
      message: 'The horizontal column is missing.\nThe vertical column is missing.',
    }),
  ).toEqual({
    tone: 'warning',
    message: 'This change would break the chart',
    body: 'The horizontal column is missing.',
    details: ['The vertical column is missing.'],
  });
});
