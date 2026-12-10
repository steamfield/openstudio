import { expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { choroplethProject } from '../../test/fixtures/map-geographies';
import { lockedIdentityField, newProject, prepareProject, sourceIdentityField } from '../project';
import { withRowIdentity } from './row-identity';

it('adds a hidden identity to a sample keyed on a visible column', () => {
  const project = newProject(
    structuredClone(referencePatterns.find(({ id }) => id === 'ranking')!.spec),
  );
  let id = 0;
  const next = withRowIdentity(project, { now: () => 0, newId: () => `row-${++id}` });
  expect(next).toEqual(
    prepareProject(
      {
        ...project,
        source: project.source.map((row, index) => ({ _rowId: `row-${index + 1}`, ...row })),
        sourceKey: 'country',
        sourceFields: { ...project.sourceFields, _rowId: { type: 'text', role: 'identity' } },
      },
      project.recipe,
    ),
  );
  expect(sourceIdentityField(project)).toBe('country');
  expect(sourceIdentityField(next)).toBe('_rowId');
  expect(lockedIdentityField(project)).toBeUndefined();
  expect(lockedIdentityField(next)).toBe('_rowId');
  expect(withRowIdentity(next, { now: () => 0, newId: () => 'unused' })).toEqual(next);
});

it('gives matched map rows a hidden identity instead of Region id', () => {
  const project = choroplethProject();
  let id = 0;
  const result = withRowIdentity(project, { now: () => 0, newId: () => `map-${++id}` });
  expect(result).toEqual(
    prepareProject(
      {
        ...project,
        source: project.source.map((row, index) => ({ _rowId: `map-${index + 1}`, ...row })),
        sourceKey: '_rowId',
        sourceFields: { ...project.sourceFields, _rowId: { type: 'text', role: 'identity' } },
      },
      project.recipe,
    ),
  );
  expect(sourceIdentityField(result)).toBe('_rowId');
});
