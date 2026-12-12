import { CHART_TYPE_LABELS } from '@openstudio/core/chart-type';
import { newProject, serializeProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { CLARITY_SNAPSHOT } from '@openstudio/core/theme/built-in';
import { describe, expect, it } from 'vitest';
import { chartTitle, recordFor } from './chart-record';

const line = chartProject('line', { refine: 0 });

describe('chart titles', () => {
  it('reads text and object titles and has a fallback for missing or blank titles', () => {
    expect(chartTitle({ ...line.spec, chrome: { title: 'Annual sales' } })).toBe('Annual sales');
    expect(chartTitle({ ...line.spec, chrome: { title: { text: '全年销售' } } })).toBe('全年销售');
    expect(chartTitle({ ...line.spec, chrome: { title: '   ' } })).toBe('Untitled chart');
    expect(chartTitle({ ...line.spec, chrome: {} })).toBe('Untitled chart');
  });
});

describe('chart metadata', () => {
  // The authored reference catalog is the inventory being described, including legacy theme snapshots.
  it.each(referencePatterns)('describes the stored $id project', ({ spec }) => {
    const project = newProject({ ...spec, chrome: { ...spec.chrome, title: '全年销售' } });
    const meta = recordFor(project, null, 100);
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
    const before = { ...recordFor(chartProject('line', { refine: 0 }), null, 100), revision: 5 };
    const project = chartProject('line', { title: 'Revised title', refine: 0 });
    expect(recordFor(project, before, 200)).toMatchObject({
      id: before.id,
      createdAt: 100,
      updatedAt: 200,
      revision: 5,
      title: 'Revised title',
    });
  });
});

it('records Clarity inferred from a legacy sparse snapshot', () => {
  expect(recordFor(newProject({ ...line.spec, theme: CLARITY_SNAPSHOT }), null, 100).themeId).toBe(
    'clarity',
  );
});
