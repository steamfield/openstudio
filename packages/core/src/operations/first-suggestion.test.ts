import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { pastedProject } from '../../test/generate/charts';
import { rankingTable } from '../../test/generate/tables-series';
import { readAssignment } from '../chart-types/assign';
import { chartTypeDef } from '../chart-types/registry';
import { newChartFromText } from '../new-chart';
import { updateSpec } from '../project';

describe('First suggestion', () => {
  it('opens pasted year, company and revenue as a Line grouped by company', () => {
    const project = newChartFromText(
      'year,company,revenue\n2024-01-01,A,1\n2024-01-01,B,2\n2024-01-02,A,3\n2024-01-02,B,4',
    );
    const result = run(project, 'chartType.applyFirstSuggestion', {});
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    const def = chartTypeDef('line');
    if (!def) throw new Error('Missing line');
    expect(result).toEqual({
      ok: true,
      project: updateSpec(
        project,
        def.build(project.spec, { labels: ['year'], values: ['revenue'], groupBy: ['company'] }),
      ),
      label: 'Change chart type to Line',
    });
    expect(result.project.chartType).toBe('line');
    expect(readAssignment(result.project.spec)).toEqual({
      labels: ['year'],
      values: ['revenue'],
      groupBy: ['company'],
    });
  });

  it('refuses when Bar, Column and Donut all fail to build repeated categories', () => {
    const project = newChartFromText('region,product,sales\nWest,A,2\nWest,B,3');
    const before = structuredClone(project);
    expect(run(project, 'chartType.applyFirstSuggestion', {})).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose a chart type.',
    });
    expect(project).toEqual(before);
  });

  it('refuses text-only data with no suggestions', () => {
    const project = newChartFromText('region,product\nWest,A\nEast,B');
    expect(run(project, 'chartType.applyFirstSuggestion', {})).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose a chart type.',
    });
  });

  it('builds a Bar when category values are unique', () => {
    const project = newChartFromText('region,sales\nWest,2\nEast,3');
    const result = run(project, 'chartType.applyFirstSuggestion', {});
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    const def = chartTypeDef('bar');
    if (!def) throw new Error('Missing bar');
    expect(result).toEqual({
      ok: true,
      project: updateSpec(
        project,
        def.build(project.spec, { labels: ['region'], values: ['sales'] }),
      ),
      label: 'Change chart type to Bar',
    });
    expect(result.project.chartType).toBe('bar');
    expect(readAssignment(result.project.spec)).toEqual({ labels: ['region'], values: ['sales'] });
  });

  it('keeps a large categorical table intact with the Table operation label', () => {
    const project = pastedProject(
      rankingTable({
        entityNames: Array.from({ length: 1200 }, (_, index) => `District ${index + 1}`),
      }),
    );
    expect(run(project, 'chartType.applyFirstSuggestion', {})).toEqual({
      ok: true,
      project,
      label: 'Change chart type to Table',
    });
  });
});
