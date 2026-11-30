import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates } from '../../test/fixtures/phase-3-projects';
import { newProject, updateSpec } from '../project';
import type { OperationName } from './types';

const project = newProject({ ...rates, mark: 'point' });
const responsive = { preserveEnd: true, labelSummary: true };

describe('Chart type operations', () => {
  it('chooses Lines from the gallery with the current roles and records the type', () => {
    expectEdit(
      project,
      { name: 'chartType.choose', input: { type: 'line' } },
      { ...updateSpec(project, { ...rates, mark: 'line', responsive }), chartType: 'line' },
      'Change chart type to Line',
    );
  });

  it('retains the design when its gallery tile is chosen again', () => {
    const line = newProject(rates);
    expect(run(line, 'chartType.choose', { type: 'line' })).toMatchObject({
      ok: true,
      project: line,
    });
  });

  it('refuses Scatter when the data does not contain two numeric fields', () => {
    expect(run(newProject(revenueSpec), 'chartType.choose', { type: 'point' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Needs two numeric columns',
    });
  });

  it.each<[OperationName, unknown, string]>([
    ['chartType.choose', { type: 'unknown' }, 'type'],
    ['chartType.choose', { type: 'line', assignment: false }, 'assignment'],
  ])('%s rejects malformed input', (name, input, field) => {
    expectBadInput(project, name, input, field);
  });
});
