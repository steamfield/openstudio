import { CHART_TYPE_LABELS } from '@openstudio/core/chart-type';
import { newProject, serializeProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { CLARITY_SNAPSHOT } from '@openstudio/core/theme/built-in';
import { describe, expect, it } from 'vitest';
import { chartHash, DEFAULT_ROUTE, parseAppRoute } from '../app/routes';
import { createMemoryStore } from '../store/memory-store';
import { chartTitle, recordFor } from './chart-record';
import { renameChart } from './library-actions';

describe('chart titles', () => {
  it('reads text and object titles and has a fallback for missing or blank titles', () => {
    expect(chartTitle({ ...revenueSpec, chrome: { title: 'Annual sales' } })).toBe('Annual sales');
    expect(chartTitle({ ...revenueSpec, chrome: { title: { text: '全年销售' } } })).toBe(
      '全年销售',
    );
    expect(chartTitle({ ...revenueSpec, chrome: { title: '   ' } })).toBe('Untitled chart');
    expect(chartTitle({ ...revenueSpec, chrome: {} })).toBe('Untitled chart');
  });
});

describe('chart metadata', () => {
  it.each(referencePatterns)('describes the stored $id project', ({ spec }) => {
    const project = newProject({ ...spec, chrome: { ...spec.chrome, title: '全年销售' } });
    const meta = recordFor(project, null, 100);
    expect(parseAppRoute(chartHash(meta.id, DEFAULT_ROUTE))).toMatchObject({
      name: 'chart',
      id: meta.id,
    });
    expect(meta).toEqual({
      id: meta.id,
      title: '全年销售',
      typeLabel: CHART_TYPE_LABELS[project.chartType],
      createdAt: 100,
      updatedAt: 100,
      revision: 0,
      bytes: new TextEncoder().encode(serializeProject(project)).length,
      formatVersion: 2,
      status: 'ok',
      themeId: spec.theme === undefined ? undefined : 'clarity',
    });
  });

  it('keeps identity, creation time and the last known revision when updating the project', () => {
    const before = { ...recordFor(newProject(revenueSpec), null, 100), revision: 5 };
    const project = newProject({ ...revenueSpec, chrome: { title: 'Revised title' } });
    expect(recordFor(project, before, 200)).toMatchObject({
      id: before.id,
      createdAt: 100,
      updatedAt: 200,
      revision: 5,
      title: 'Revised title',
    });
  });
});

it('writes the project theme reference into chart metadata and clears stale references on rename', async () => {
  const project = newProject({ ...revenueSpec, theme: { fonts: { family: 'Georgia' } } });
  project.theme = { ref: { id: 'herald', name: 'Herald' } };
  const meta = recordFor(project, null, 100);
  expect(meta.themeId).toBe('herald');
  project.theme = {};
  const store = createMemoryStore();
  await store.put({ meta, body: serializeProject(project) });
  const renamed = await renameChart(store, meta.id, 'Renamed', 200);
  expect(renamed).toHaveProperty('themeId', undefined);
  expect((await store.get(meta.id))?.meta).toHaveProperty('themeId', undefined);
});

it('records Clarity inferred from a legacy sparse snapshot', () => {
  expect(
    recordFor(newProject({ ...revenueSpec, theme: CLARITY_SNAPSHOT }), null, 100).themeId,
  ).toBe('clarity');
});
