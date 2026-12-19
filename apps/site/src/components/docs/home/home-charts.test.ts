/**
 * The docs home's charts: the lead is the walkthrough's end state, and each
 * chart types cell draws a chart of its own gallery group.
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import { FIRST_CHART_CHART_TITLE, STORY_SERIES } from '../../../docs-demos/get-started/first-chart';
import { colorsOf } from '../../../docs-demos/get-started/first-chart-project';
import { galleryOf } from '../../../lib/studio-chart-gallery';
import { chartTypeGroups } from '../../../lib/studio-chart-types';
import { titleOf } from '../../../lib/studio-data';
import { CELL_DRAWS, cellChart, cellProject, leadProject } from './home-charts';

describe('the lead chart', () => {
  it('is the line chart Make your first chart ends on, titled, with the student pass highlighted', () => {
    const project = leadProject();
    expect(galleryOf(project).current).toBe('line');
    expect(titleOf(project)).toBe(FIRST_CHART_CHART_TITLE);
    expect(colorsOf(project).highlighted).toEqual([STORY_SERIES]);
  });
});

describe('the chart types cells', () => {
  const groups = chartTypeGroups();

  it('has a cell for every gallery group and none for a group the gallery does not have', () => {
    expect(Object.keys(CELL_DRAWS).sort()).toEqual(groups.map((group) => group.name).sort());
  });

  it.each(groups.map((group) => [group.name, group.types.map((type) => type.id)] as const))(
    '%s draws one of its own types, with no title, notes or attribution',
    (name, types) => {
      const project = cellProject(name);
      expect(types).toContain(galleryOf(project).current);
      const { light, dark } = cellChart(name, 'test');
      expect(light).toContain('<svg');
      expect(dark).toContain('<svg');
      expect(light).not.toContain('oc-watermark');
      expect(project.spec).not.toHaveProperty(['chrome', 'title'], expect.stringMatching(/\S/));
    },
  );
});
