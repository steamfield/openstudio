/** Alt text preserves authored accessibility settings. */
import { expect, it, test } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates, ratesTable } from '../../test/fixtures/phase-3-projects';
import { newProject, updateSpec } from '../project';
import { altTextOf } from './alt-text';

it('sets alt text and removes the legacy description', () => {
  const start = newProject({ ...rates, description: 'Old', a11y: { table: false } });
  expectEdit(
    start,
    { name: 'text.setAltText', input: { text: 'Sales over time' } },
    updateSpec(start, { ...rates, a11y: { table: false, description: 'Sales over time' } }),
    'Set the alt text',
  );
});
it('clears both descriptions and removes an emptied a11y object', () => {
  const start = newProject({ ...rates, description: 'Old', a11y: { description: 'Authored' } });
  expectEdit(
    start,
    { name: 'text.setAltText', input: { text: '' } },
    updateSpec(start, rates),
    'Use automatic alt text',
  );
});
it('reads authored a11y before the legacy description', () => {
  expect(altTextOf({ ...rates, description: 'Old', a11y: { description: 'New' } })).toBe('New');
  expect(altTextOf({ ...rates, description: 'Old' })).toBe('Old');
  expect(altTextOf(ratesTable)).toBe('');
});

it.each(['table', 'map'])('writes and reads alt text on a %s', (kind) => {
  const spec = referencePatterns.find(({ id }) => id === kind)?.spec;
  if (!spec || !('type' in spec) || (spec.type !== 'table' && spec.type !== 'map'))
    throw new Error('Expected table or map');
  const project = newProject(spec);
  expectEdit(
    project,
    { name: 'text.setAltText', input: { text: 'Accessible summary' } },
    updateSpec(project, { ...spec, a11y: { description: 'Accessible summary' } }),
    'Set the alt text',
  );
  expect(altTextOf({ ...spec, a11y: { description: 'Accessible summary' } })).toBe(
    'Accessible summary',
  );
});
it.each(['table', 'map'])('clears the last accessible description on a %s', (kind) => {
  const spec = referencePatterns.find(({ id }) => id === kind)?.spec;
  if (!spec || !('type' in spec) || (spec.type !== 'table' && spec.type !== 'map'))
    throw new Error('Expected table or map');
  const project = newProject({ ...spec, a11y: { description: 'Accessible summary' } });
  expectEdit(
    project,
    { name: 'text.setAltText', input: { text: '' } },
    updateSpec(project, spec),
    'Use automatic alt text',
  );
});

test('alt text is trimmed and whitespace clears the legacy description', () => {
  const project = newProject({ ...rates, description: 'Legacy' });
  const written = run(project, 'text.setAltText', { text: '  Sales  ' });
  expect(written).toMatchObject({
    ok: true,
    label: 'Set the alt text',
    project: { spec: { a11y: { description: 'Sales' } } },
  });
  const cleared = run(project, 'text.setAltText', { text: '  \n  ' });
  expect(cleared).toMatchObject({ ok: true, label: 'Use automatic alt text' });
  if (cleared.ok) expect(cleared.project.spec).toEqual(rates);
});
