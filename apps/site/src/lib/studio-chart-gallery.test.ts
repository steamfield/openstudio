import { expect, it } from 'vitest';
import { start } from '../docs-demos/make-the-chart/choose-a-chart-type/choose-a-chart-type-project';
import { galleryOf, suggestionCall } from './studio-chart-gallery';
import { demoContext, runOperation } from './studio-demo-operations';

it('reads the real question ranking and preserves assignments when applying a suggestion', () => {
  const project = start();
  expect(galleryOf(project, 'change').suggestions).toEqual([
    { id: 'line', name: 'Line', disabledReason: undefined },
    { id: 'area', name: 'Area', disabledReason: undefined },
    { id: 'column', name: 'Column', disabledReason: undefined },
  ]);
  const call = suggestionCall(project, 'area');
  expect(call).toEqual({
    name: 'chartType.choose',
    input: { type: 'area', assignment: { labels: ['Date'], values: ['Trips'], groupBy: ['Pass'] } },
  });
  if (!call) throw new Error('Missing suggestion');
  const result = runOperation(project, call, demoContext('gallery'));
  if (!result.ok) throw new Error(result.message);
  expect({
    type: galleryOf(result.project).current,
    assignment: galleryOf(result.project).assignment,
    label: result.label,
  }).toEqual({
    type: 'area',
    assignment: { labels: ['Date'], values: ['Trips'], groupBy: ['Pass'] },
    label: 'Change chart type to Area',
  });
  expect(suggestionCall(project, 'unknown')).toBeNull();
});
