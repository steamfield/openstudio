import type { ChartSpec } from '@opendata-ai/openchart-core';
import { applySpecPatch, compileChart, diagnoseChart } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates } from '../../test/fixtures/phase-3-projects';
import { newProject, updateSpec } from '../project';
import type { OperationName } from './types';

const spec: ChartSpec = { ...rates, theme: { fonts: { sizes: { axisTick: 8 } } } };
const project = newProject(spec);

function axisFix() {
  const layout = compileChart(spec, { width: 640, height: 480, onWarn: () => {} });
  const patch = diagnoseChart(spec, layout).find(({ code }) => code === 'type.small-axis')?.fix;
  if (!patch) throw new Error('The chart with small axis labels must offer an improvement.');
  return patch;
}

describe('Publish operations', () => {
  it('applies the engine improvement using the engine’s label', () => {
    const patch = axisFix();
    expectEdit(
      project,
      { name: 'publish.applyFix', input: { patch } },
      updateSpec(project, applySpecPatch(spec, patch).spec),
      patch.label,
    );
  });

  it('refuses a fix whose precondition predates a document edit', () => {
    const patch = axisFix();
    const edited = updateSpec(project, { ...spec, chrome: { title: 'Changed after review' } });
    expect(run(edited, 'publish.applyFix', { patch })).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'The document changed. Close this preview and run the review again.',
    });
  });

  it.each([
    ['chart', 'Publish the columns the chart reads'],
    [['Year', 'Rate'], 'Publish the Year and Rate columns'],
    [['Rate'], 'Publish the Rate column'],
    [[], 'Publish no columns'],
  ] as const)(
    'sets the publication columns to %j and keeps the separate download policy',
    (choice, label) => {
      const columns = choice === 'chart' ? choice : [...choice];
      const start = { ...project, published: { columns: ['Rate'], getTheData: ['Region'] } };
      expectEdit(
        start,
        { name: 'published.setColumns', input: { columns } },
        { ...start, published: { ...start.published, columns } },
        label,
      );
    },
  );

  it('sets the separate Get the data columns without editing the chart', () => {
    const start = { ...project, published: { columns: ['Rate'] } };
    const columns = ['Region', 'Company'];
    expectEdit(
      start,
      { name: 'published.setGetTheData', input: { columns } },
      { ...start, published: { ...start.published, getTheData: columns } },
      'Offer the Region and Company columns in Get the data',
    );
  });

  it('turns off Get the data and preserves the publication columns', () => {
    const start = { ...project, published: { columns: ['Rate'], getTheData: ['Region'] } };
    expectEdit(
      start,
      { name: 'published.turnOffGetTheData', input: {} },
      { ...start, published: { columns: ['Rate'] } },
      'Turn off Get the data',
    );
  });

  it('refuses to turn off Get the data when it is already off', () => {
    expect(run(project, 'published.turnOffGetTheData', {})).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Get the data is already off.',
    });
  });

  it('refuses an empty Get the data column list', () => {
    expect(run(project, 'published.setGetTheData', { columns: [] })).toEqual({
      ok: false,
      reason: 'input',
      message: '“columns” must name at least one column. Turn off Get the data instead.',
    });
  });

  it.each<[OperationName, unknown, string]>([
    ['publish.applyFix', { patch: 'latest' }, 'patch'],
    ['published.setColumns', { columns: ['Year', 7] }, 'columns'],
    ['published.setGetTheData', { columns: 'chart' }, 'columns'],
  ])('%s rejects malformed input', (name, input, field) => {
    expectBadInput(project, name, input, field);
  });
});
