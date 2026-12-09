import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates } from '../../test/fixtures/phase-3-projects';
import { readAssignment } from '../chart-types/assign';
import { chartTypeDef } from '../chart-types/registry';
import { CompositionError } from '../composition';
import { newProject, updateSpec } from '../project';

const repeats = '6 categories repeat. Sum them, average them, or show a table.';

describe('Chart type operations', () => {
  it('chooses Lines from the gallery with the current roles and records the type', () => {
    const project = newProject({ ...rates, mark: 'point' });
    const responsive = { preserveEnd: true, labelSummary: true };
    expectEdit(
      project,
      { name: 'chartType.choose', input: { type: 'line' } },
      { ...updateSpec(project, { ...rates, mark: 'line', responsive }), chartType: 'line' },
      'Change chart type to Line',
    );
  });
  it('keeps the current roles when choosing Grouped bar', () => {
    const project = newProject(revenueSpec);
    const result = run(project, 'chartType.choose', { type: 'grouped-bar' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    const def = chartTypeDef('grouped-bar');
    if (!def) throw new Error('Missing grouped bar');
    expect(result).toEqual({
      ok: true,
      project: updateSpec(project, {
        ...def.build(project.spec, { labels: ['year'], values: ['revenue'], groupBy: ['company'] }),
        // The build starts from compose's defaults; the authored layout carries over.
        chromeLayout: 'grow',
      }),
      label: 'Change chart type to Grouped bar',
    });
    expect(result.project.chartType).toBe('grouped-bar');
    expect(readAssignment(result.project.spec)).toEqual({
      labels: ['year'],
      values: ['revenue'],
      groupBy: ['company'],
    });
  });

  it('fills required roles that the current type did not have', () => {
    const project = newProject({
      ...rates,
      encoding: { x: rates.encoding.x, y: rates.encoding.y },
    });
    const result = run(project, 'chartType.choose', { type: 'grouped-bar' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(readAssignment(result.project.spec)).toEqual({
      labels: ['Year'],
      values: ['Rate'],
      groupBy: ['Region'],
    });
  });

  it('a choose of the type already in use with no assignment records nothing', () => {
    const project = newProject(rates);
    const result = run(project, 'chartType.choose', { type: 'line' });
    expect(result).toEqual({ ok: true, project, label: 'Change chart type to Line' });
    if (result.ok) expect(result.project).toBe(project);
  });

  it('refuses Bar on revenue when years repeat', () => {
    const project = newProject(revenueSpec);
    const before = structuredClone(project);
    const result = run(project, 'chartType.choose', { type: 'bar' });
    expect(result).toEqual({ ok: false, reason: 'refused', message: repeats });
    if (result.ok) throw new Error('Expected refusal');
    expect(result.cause).toBeInstanceOf(Error);
    if (!(result.cause instanceof Error)) throw new Error('Expected refusal cause');
    expect(result.cause.cause).toBeInstanceOf(CompositionError);
    expect(project).toEqual(before);
  });

  it('refuses Scatter when the data does not contain two numeric fields', () => {
    expect(run(newProject(revenueSpec), 'chartType.choose', { type: 'point' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Needs two numeric columns',
    });
  });

  it.each(['map', 'custom'] as const)('refuses %s outside the gallery', (type) => {
    expect(run(newProject(rates), 'chartType.choose', { type })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose a chart type from the gallery.',
    });
  });

  it('derives the result from its built shape when Group by is the Labels field', () => {
    const project = newProject({
      ...rates,
      data: rates.data.map((row, index) => ({ ...row, Region: `Region ${index}` })),
    });
    const result = run(project, 'chartType.choose', {
      type: 'grouped-bar',
      assignment: { labels: ['Region'], values: ['Rate'], groupBy: ['Region'] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.project.chartType).toBe('bar');
  });

  it('rejects an unknown type and a malformed assignment', () => {
    expect(run(newProject(rates), 'chartType.choose', { type: 'unknown' })).toEqual({
      ok: false,
      reason: 'input',
      message:
        '“type” must be one of bar, stacked-bar, grouped-bar, split-bars, lollipop, dot, range, column, stacked-column, grouped-column, line, area, stacked-area, pie, donut, election-donut, histogram, point, table, choropleth, map, custom; received "unknown".',
    });
    expectBadInput(
      newProject(rates),
      'chartType.choose',
      { type: 'line', assignment: false },
      'assignment',
    );
  });
});
