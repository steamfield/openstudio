import { recommendCompositions } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { compose, encodingRows } from '../core/composition';
import type { OperationName } from '../core/operations/types';
import { newProject, updateSpec } from '../core/project';
import { defaultRoles, suggestionSpec } from '../steps/visualize/chart-type/gallery';
import { expectBadInput, expectEdit, run } from '../test/fixtures/operation-assertions';
import { rates } from '../test/fixtures/phase-3-projects';

const project = newProject({ ...rates, mark: 'point' });
const roles = { ...defaultRoles(rates), y: 'Revenue' };

describe('Chart type operations', () => {
  it('chooses Lines from the gallery with the current roles and records the type', () => {
    const next = compose(project.spec, 'line', defaultRoles(project.spec));
    expectEdit(
      project,
      { name: 'chartType.choose', input: { type: 'line' } },
      { ...updateSpec(project, next), chartType: 'line' },
      'Change chart type to Lines',
    );
  });

  it('retains the design when its gallery tile is chosen again', () => {
    const line = newProject(rates);
    expect(run(line, 'chartType.choose', { type: 'line' })).toMatchObject({
      ok: true,
      project: line,
    });
  });

  it('refuses Scatter when the current axes do not contain two numeric fields', () => {
    expect(run(newProject(rates), 'chartType.choose', { type: 'point' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Scatter plots require two numeric fields.',
    });
  });

  it('applies the selected composition roles and records its type', () => {
    const line = newProject(rates);
    expectEdit(
      line,
      { name: 'chartType.compose', input: { type: 'line', roles } },
      { ...updateSpec(line, compose(rates, 'line', roles)), chartType: 'line' },
      'Plot Year across and Revenue up as Lines',
    );
  });

  it('refuses a composition without the required fields', () => {
    expect(
      run(project, 'chartType.compose', { type: 'line', roles: { ...roles, y: '' } }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'Choose fields for both axes before applying the composition.',
    });
  });

  it('recomputes a suggestion by id and records its type', () => {
    const recommendation = recommendCompositions(encodingRows(project.spec), 'change', {
      time: 'Year',
      measure: 'Rate',
      series: 'Company',
    }).recommendations.find(({ id }) => id === 'trend');
    if (!recommendation) throw new Error('The time-series fixture must recommend a trend.');
    const next = suggestionSpec(project.spec, recommendation);
    if (!next) throw new Error('The trend recommendation must have a supported spec.');
    expectEdit(
      project,
      { name: 'chartType.applySuggestion', input: { id: recommendation.id } },
      { ...updateSpec(project, next), chartType: 'line' },
      `Use the suggestion “${recommendation.title}”`,
    );
  });

  it('refuses an id outside the current suggestions', () => {
    const empty = newProject({ ...rates, data: [] });
    expect(run(empty, 'chartType.applySuggestion', { id: 'trend' })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: expect.stringMatching(/suggestion/i),
    });
  });

  it.each<[OperationName, unknown, string]>([
    ['chartType.choose', { type: 'donut' }, 'type'],
    ['chartType.compose', { type: 'line', roles: false }, 'roles'],
    ['chartType.applySuggestion', { id: 3 }, 'id'],
  ])('%s rejects malformed input', (name, input, field) => {
    expectBadInput(project, name, input, field);
  });
});
