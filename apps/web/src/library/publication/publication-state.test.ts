import type { PublicationSummary } from '@openstudio/library/publishing';
import { expect, test } from 'vitest';
import {
  askToUnpublish,
  canTakeDown,
  changeKey,
  liveAmong,
  liveById,
  publicationLabel,
  unpublishFirstSentence,
} from './publication-state';

function summary(chartId: string, overrides: Partial<PublicationSummary> = {}) {
  return {
    chartId,
    version: 1,
    published: true,
    fingerprint: 'f',
    publishedBy: 'bea',
    publisher: 'Bea',
    publishedAt: 1,
    title: chartId,
    url: `https://example.test/p/${chartId}/`,
    noindex: false,
    ...overrides,
  } satisfies PublicationSummary;
}

test('only published summaries count as live', () => {
  const taken = summary('old', { published: false, url: null });
  expect([...liveById([summary('a'), taken]).keys()]).toEqual(['a']);
});

test('the label is Draft without a live copy and Unpublished changes only when the server says so', () => {
  expect(publicationLabel(undefined, 'changed')).toBe('Draft');
  expect(publicationLabel(summary('a'), 'checking')).toBe('Published');
  expect(publicationLabel(summary('a'), 'same')).toBe('Published');
  expect(publicationLabel(summary('a'), 'failed')).toBe('Published');
  expect(publicationLabel(summary('a'), 'changed')).toBe('Unpublished changes');
});

test('a change check is asked again after a save or a new publication', () => {
  expect(new Set([changeKey('a', 1, 1), changeKey('a', 2, 1), changeKey('a', 1, 2)]).size).toBe(3);
});

test('the live charts in a choice keep the chosen order and titles', () => {
  const live = liveById([summary('b'), summary('a')]);
  const chosen = [
    { id: 'a', title: 'A' },
    { id: 'draft', title: 'Draft' },
    { id: 'b', title: 'B' },
  ];
  expect(liveAmong(chosen, live)).toEqual([
    { id: 'a', title: 'A', summary: summary('a') },
    { id: 'b', title: 'B', summary: summary('b') },
  ]);
});

test('the publisher and admins can take a chart down, other members cannot', () => {
  expect(canTakeDown(summary('a'), { id: 'bea', role: 'member' })).toBe(true);
  expect(canTakeDown(summary('a'), { id: 'ada', role: 'admin' })).toBe(true);
  expect(canTakeDown(summary('a'), { id: 'cy', role: 'member' })).toBe(false);
});

test('the dialog says how much of the choice is published', () => {
  expect(unpublishFirstSentence(1, 1)).toBe(
    'This chart is published. Unpublish it before you delete it.',
  );
  expect(unpublishFirstSentence(1, 3)).toBe(
    '1 of the 3 charts you chose is published. Unpublish them before you delete any of them.',
  );
  expect(unpublishFirstSentence(2, 3)).toBe(
    '2 of the 3 charts you chose are published. Unpublish them before you delete any of them.',
  );
});

test('the guidance names the publisher when the server knows them', () => {
  expect(askToUnpublish(summary('a'))).toBe('Bea or an admin can unpublish it.');
  expect(askToUnpublish(summary('a', { publisher: null }))).toBe('An admin can unpublish it.');
});
