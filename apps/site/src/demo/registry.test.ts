import { expect, it } from 'vitest';
import { meta } from '../docs-demos/get-started/first-chart';
import { demoEntry } from './registry';

it('names an unknown demo id in its RangeError', () => {
  expect(() => demoEntry('nope')).toThrow(RangeError);
  expect(() => demoEntry('nope')).toThrow(new RangeError('There is no demo named "nope".'));
});

it('registers W1 as a walkthrough whose metadata loads its seven chapters', async () => {
  const entry = demoEntry('docs/get-started/make-your-first-chart');
  expect({ id: entry.id, kind: entry.kind, island: entry.island }).toEqual({
    id: 'docs/get-started/make-your-first-chart',
    kind: 'walkthrough',
    island: 'FirstChart',
  });
  const loaded = await entry.meta();
  expect(loaded).toBe(meta);
  expect(loaded.title).toBe('Make your first chart');
  expect(loaded.chapters.map(({ caption }) => caption)).toEqual([
    'Open New chart from your charts.',
    'Paste your table into the box. A spreadsheet’s cells paste as a table.',
    'Press Create chart. The editor reads your columns and picks a chart, here a line chart.',
    'Go to Visualize, then Annotate, and give the chart a title that says what it shows.',
    'Open Refine › Colors and choose Highlight, which starts on Monthly pass. Tick Student pass and untick Monthly pass.',
    'Press Undo to take back the last change, then Redo to put it back. Point at either to see the change.',
    'Go to Publish and press Export image to save a PNG.',
  ]);
});
