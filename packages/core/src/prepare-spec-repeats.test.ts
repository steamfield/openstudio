/** Authored transforms still enforce unique plotted observations after Data edits. */

import { expect, it } from 'vitest';
import { dataTable } from '../test/generate/tables-custom';
import { RepeatedObservationsError } from './composition';
import { applyOperation } from './operations/apply';
import { newProject } from './project';

// The gallery would replace the authored transform or encoding under test.
const project = newProject({
  mark: 'bar',
  data: dataTable([
    { Region: 'North', Base: 10 },
    { Region: 'East', Base: 20 },
  ]).rows,
  transform: [{ calculate: { op: '*', field: 'Base', value: 2 }, as: 'Value' }],
  encoding: {
    x: { field: 'Region', type: 'nominal' },
    y: { field: 'Value', type: 'quantitative' },
  },
});
const context = { now: () => 0, newId: () => 'edit' };

it('refuses a Data edit that repeats a plotted category after an authored transform', () => {
  const before = structuredClone(project);
  const edited = applyOperation(
    project,
    {
      name: 'data.setCells',
      input: { start: { row: 1, column: 'Region' }, cells: [['North']] },
    },
    context,
  );
  expect(edited).toEqual({
    ok: false,
    reason: 'refused',
    message: '1 category repeats. Sum them, average them, or show a table.',
  });
  if (edited.ok) throw new Error('Expected a repeats refusal.');
  expect(edited.cause).toBeInstanceOf(RepeatedObservationsError);
  if (!(edited.cause instanceof RepeatedObservationsError))
    throw new Error('Expected repeat details.');
  expect(edited.cause).toEqual(new RepeatedObservationsError(1, ['Region'], 'Value'));
  expect({ ...edited.cause }).toEqual({
    name: 'RepeatedObservationsError',
    count: 1,
    blankRows: 0,
    groupby: ['Region'],
    field: 'Value',
  });
  expect(project).toEqual(before);
});

it('commits a Data edit whose plotted category stays unique after an authored transform', () => {
  const edited = applyOperation(
    project,
    {
      name: 'data.setCells',
      input: { start: { row: 1, column: 'Region' }, cells: [['South']] },
    },
    context,
  );
  expect(edited).toEqual({
    ok: true,
    label: 'Edit Region, row 2',
    project: {
      ...project,
      source: [project.source[0], { ...project.source[1], Region: 'South' }],
      spec: {
        ...project.spec,
        data: [project.spec.data[0], { ...project.spec.data[1], Region: 'South' }],
      },
    },
  });
});
