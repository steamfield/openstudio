import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { pastedProject } from '../../test/generate/charts';
import { dataTable } from '../../test/generate/tables-custom';
import { rankingTable } from '../../test/generate/tables-series';
import { readAssignment } from '../chart-types/assign';
import { chartTypeDef } from '../chart-types/registry';
import { updateSpec } from '../project';

describe('First suggestion', () => {
  it('opens pasted year, company and revenue as a Line grouped by company', () => {
    const project = pastedProject(
      dataTable([
        { year: '2024-01-01', company: 'A', revenue: '1' },
        { year: '2024-01-01', company: 'B', revenue: '2' },
        { year: '2024-01-02', company: 'A', revenue: '3' },
        { year: '2024-01-02', company: 'B', revenue: '4' },
      ]),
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
    const project = pastedProject(
      dataTable([
        { region: 'West', product: 'A', sales: '2' },
        { region: 'West', product: 'B', sales: '3' },
      ]),
    );
    const before = structuredClone(project);
    expect(run(project, 'chartType.applyFirstSuggestion', {})).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose a chart type.',
    });
    expect(project).toEqual(before);
  });

  it('refuses text-only data with no suggestions', () => {
    const project = pastedProject(
      dataTable([
        { region: 'West', product: 'A' },
        { region: 'East', product: 'B' },
      ]),
    );
    expect(run(project, 'chartType.applyFirstSuggestion', {})).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose a chart type.',
    });
  });

  it('builds a Bar when category values are unique', () => {
    const project = pastedProject(
      dataTable([
        { region: 'West', sales: '2' },
        { region: 'East', sales: '3' },
      ]),
    );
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

it('keeps a regional bar when a date is present but the labels are regions', () => {
  const table = pastedProject(
    dataTable([
      { Region: 'North', Sales: '80', Day: '2024-01-01' },
      { Region: 'South', Sales: '100', Day: '2024-02-01' },
    ]),
  );
  const bar = run(table, 'chartType.choose', {
    type: 'bar',
    assignment: { labels: ['Region'], values: ['Sales'] },
  });
  if (!bar.ok) throw new Error(bar.message);
  expect(run(bar.project, 'chartType.applyFirstSuggestion', {})).toEqual({
    ok: true,
    project: bar.project,
    label: 'Change chart type to Bar',
  });
});
