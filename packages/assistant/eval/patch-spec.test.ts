/** Checks atomic patch refusal and JSON pointer assignment through the public evaluation baseline. */
import { readFileSync } from 'node:fs';
import { OperationInputError } from '@openstudio/core/operations/types';
import { parseProject } from '@openstudio/core/project';
import { expect, it } from 'vitest';
import { patchSpec } from './patch-spec';

const fixture = readFileSync(
  new URL('../../core/src/evaluation/fixtures/visits.studio.json', import.meta.url),
  'utf8',
);

it.each([
  { input: null, message: 'patches must be a non-empty array of { pointer, value }.' },
  { input: {}, message: 'patches must be a non-empty array of { pointer, value }.' },
  { input: { patches: [] }, message: 'patches must be a non-empty array of { pointer, value }.' },
  {
    input: { patches: 'bad' },
    message: 'patches must be a non-empty array of { pointer, value }.',
  },
  {
    input: { patches: [{ pointer: '/chrome/title' }] },
    message: 'patches[0].pointer "/chrome/title": Each patch must contain only pointer and value.',
  },
  {
    input: { patches: [{ pointer: '/chrome/title', value: 'a', other: 1 }] },
    message: 'patches[0].pointer "/chrome/title": Each patch must contain only pointer and value.',
  },
  {
    input: { patches: [{ pointer: '/chrome/~2', value: 'a' }] },
    message:
      'patches[0].pointer "/chrome/~2": pointer must be a JSON pointer relative to the spec.',
  },
  {
    input: { patches: [{ pointer: 1, value: 'a' }] },
    message: 'patches[0].pointer 1: pointer must be a JSON pointer relative to the spec.',
  },
  {
    input: { patches: [{ pointer: '/__proto__/polluted', value: true }] },
    message:
      'patches[0].pointer "/__proto__/polluted": pointer must not name prototype properties.',
  },
  {
    input: { patches: [{ pointer: '/missing/title', value: 'a' }] },
    message: 'patches[0].pointer "/missing/title": no "missing" in the spec.',
  },
  {
    input: { patches: [{ pointer: '/annotations/3', value: {} }] },
    message:
      'patches[0].pointer "/annotations/3": pointer array index must name an item or the next position.',
  },
  {
    input: { patches: [{ pointer: '/chrome/title/child', value: 'a' }] },
    message:
      'patches[0].pointer "/chrome/title/child": pointer must name an object property or array item.',
  },
])('refuses $input without mutating the original project', ({ input, message }) => {
  const before = parseProject(fixture);
  const original = structuredClone(before);
  expect(() => patchSpec(before, input)).toThrowError(new OperationInputError(message));
  expect(before).toEqual(original);
});

it('refuses the whole batch when its final spec fails validation', () => {
  const before = parseProject(fixture);
  expect(() =>
    patchSpec(before, {
      patches: [
        { pointer: '/chrome/title', value: 'Changed' },
        { pointer: '/data', value: 'not rows' },
      ],
    }),
  ).toThrowError(
    new OperationInputError('patches[1].pointer "/data": Spec error: "data" must be an array'),
  );
  expect(before).toEqual(parseProject(fixture));
});

it('decodes escaped property names and appends array items on a cloned spec', () => {
  const before = parseProject(fixture);
  if ('type' in before.spec) throw new Error('The visits fixture must be a chart.');
  const note = { id: 'new', type: 'text', x: 'February', y: 550, text: 'Peak' };
  const changed = patchSpec(before, {
    patches: [
      { pointer: '/data/0/a~1b~0c', value: 'escaped' },
      { pointer: '/annotations/-', value: note },
    ],
  });
  expect(changed).toEqual({
    ...before,
    spec: {
      ...before.spec,
      data: [{ ...before.spec.data[0], 'a/b~c': 'escaped' }, before.spec.data[1]],
      annotations: [...(before.spec.annotations ?? []), note],
    },
  });
  expect(before).toEqual(parseProject(fixture));
});
