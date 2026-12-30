/** Limits, author confirmation and period evidence at the import boundary. */
import { withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { choroplethProject } from '@openstudio/core/test/fixtures/map-geographies';
import { expect, it } from 'vitest';
import { afterChartChange, boundedBrief, previousInstruction, reviewBrief } from './import-handoff';

it('requires an explicit shorter brief beyond either limit without clipping a headline', () => {
  const full = Array<string>(19).fill('x');
  const headline = `Title it “${'y'.repeat(19970)}”`;
  const exact = [...full, headline];
  expect(boundedBrief(exact)).toEqual(exact);
  expect(boundedBrief([...full, 'a', 'b'])).toBeUndefined();
  expect(boundedBrief([...full, `${headline}!`])).toBeUndefined();
});

it('uses sent words only, including after a rewritten question', () => {
  expect(reviewBrief({ question: 'Rents' })).toEqual(['Rents']);
  expect(reviewBrief({ revision: true, question: 'SQL rewrite' })).toEqual([]);
  expect(
    reviewBrief({ revision: true, question: 'SQL rewrite', brief: ['Change title'] }, 'Add year'),
  ).toEqual(['Change title', 'Add year']);
});

it('offers the previous request and just the proposed title for explicit confirmation', () => {
  const entries = [
    { role: 'you', id: '1', text: 'Can we show the year?' },
    {
      role: 'assistant',
      id: '2',
      text: 'I saw private values. Shall I use the title “State incomes, 2024” and add the year?',
      status: 'done',
      changes: [],
    },
    { role: 'you', id: '3', text: 'yes' },
    { role: 'assistant', id: '4', text: 'Checking.', status: 'done', changes: [] },
  ] satisfies import('@openstudio/core/assistant/transcript').TranscriptEntry[];
  expect(previousInstruction([...entries])).toEqual([
    'Can we show the year?',
    'Title: State incomes, 2024',
  ]);
  expect(
    previousInstruction([
      ...entries.slice(0, 2),
      { role: 'divider', id: '5', text: 'New data' },
      ...entries.slice(2),
    ]),
  ).toEqual([]);
});

it('an attached map keeps its receipt until the source changes', () => {
  const attached = choroplethProject();
  const project = withoutBundledGeometry(attached);
  const request = {
    brief: ['Keep the map'],
    source: 'a'.repeat(64),
    rows: project.source.length,
    columns: 2,
  };
  const receipt = { request, project, status: 'accepted' as const, sent: false };
  expect(afterChartChange(receipt, attached)).toBe(receipt);
  const replaced = { ...attached, source: attached.source.slice(1) };
  expect(afterChartChange(receipt, replaced)).toEqual({
    ...receipt,
    project: replaced,
    status: 'withdrawn',
  });
});
