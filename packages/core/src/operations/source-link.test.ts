/** Source links preserve names and reject non-web protocols. */
import { expect, test } from 'vitest';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates } from '../../test/fixtures/phase-3-projects';
import { newProject, updateSpec } from '../project';

test.each(['https://ex.org/new', ''])(
  'preserves authored source properties for link %j',
  (href) => {
    const authored = { text: 'BLS', style: { color: '#0f766e' }, offset: { dx: 12, dy: 4 } };
    const source = { ...authored, href: 'https://ex.org/old' };
    const spec = { ...rates, chrome: { ...rates.chrome, source } };
    const project = newProject(spec);
    expectEdit(
      project,
      { name: 'text.setSourceLink', input: { href } },
      updateSpec(project, {
        ...spec,
        chrome: { ...spec.chrome, source: href ? { ...authored, href } : authored },
      }),
      href ? `Link the source to ${href}` : 'Remove the source link',
    );
  },
);

test.each(['BLS', { text: 'BLS' }])('links a source %j', (source) => {
  const spec = { ...structuredClone(rates), chrome: { ...rates.chrome, source } };
  const project = newProject(spec);
  expectEdit(
    project,
    { name: 'text.setSourceLink', input: { href: 'https://ex.org/a' } },
    updateSpec(project, {
      ...spec,
      chrome: { ...spec.chrome, source: { text: 'BLS', href: 'https://ex.org/a' } },
    }),
    'Link the source to https://ex.org/a',
  );
});
test('clearing a source link collapses it back to text', () => {
  const spec = {
    ...structuredClone(rates),
    chrome: { ...rates.chrome, source: { text: 'BLS', href: 'https://ex.org/a' } },
  };
  const project = newProject(spec);
  expectEdit(
    project,
    { name: 'text.setSourceLink', input: { href: '' } },
    updateSpec(project, { ...spec, chrome: { ...spec.chrome, source: 'BLS' } }),
    'Remove the source link',
  );
});
test.each(['mailto:a@b.c', 'javascript:alert(1)', 'ex.org'])('refuses source href %s', (href) => {
  const project = newProject({ ...structuredClone(rates), chrome: { source: 'BLS' } });
  expect(run(project, 'text.setSourceLink', { href })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Enter a link that starts with http:// or https://.',
  });
});
test('requires a source name before a link', () => {
  const project = newProject({ ...structuredClone(rates), chrome: { source: '' } });
  expect(run(project, 'text.setSourceLink', { href: 'https://ex.org/a' })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Add a source name first, then its link.',
  });
});
