/** Acceptance belongs to one query and one set of imported values. */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { fixture } from '../../test/assistant-fixtures';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { acceptedSource, matchesAcceptedSource } from './accepted-source';
import { queryOrigin } from './query-origin';

it('matches the accepted snapshot across chart edits and refuses substituted rows or provenance', () => {
  const saved = queryOrigin({ sql: 'SELECT * FROM city/visits WHERE year = ?', params: [2024] }, 0);
  if (!saved.ok) throw Error(saved.reason);
  const { origin } = saved;
  const project = { ...fixture('visits'), dataOrigin: origin };
  const snapshot = acceptedSource(project);
  expect(snapshot).toEqual({
    datasets: ['city/visits'],
    retrievedAt: '1970-01-01T00:00:00.000Z',
    fingerprint: createHash('sha256')
      .update(JSON.stringify([origin.sql, origin.params, project.source]))
      .digest('hex'),
  });
  const edited = applyOk(project, 'text.set', { key: 'title', text: 'Visits' });
  expect(edited.label).toBe('Set the title to “Visits”');
  const [first, last] = project.source;
  expect(matchesAcceptedSource(edited.project, snapshot)).toBe(true);
  for (const source of [
    [first],
    [first, last, last],
    [first, { ...last, Visits: 1 }],
    [first, { ...last, Private: '秘密' }],
    [last, first],
  ]) {
    expect(matchesAcceptedSource({ ...project, source }, snapshot)).toBe(false);
  }
  for (const change of [
    { params: [2023] },
    { sql: `${origin.sql} LIMIT 1` },
    { datasets: ['other/table'] },
    { retrievedAt: '2024-04-30T00:00:00Z' },
  ]) {
    expect(
      matchesAcceptedSource({ ...project, dataOrigin: { ...origin, ...change } }, snapshot),
    ).toBe(false);
  }
  expect(matchesAcceptedSource(project, undefined)).toBe(false);
  expect(acceptedSource(fixture('visits'))).toBeUndefined();
  expect(matchesAcceptedSource(fixture('visits'), snapshot)).toBe(false);
});
