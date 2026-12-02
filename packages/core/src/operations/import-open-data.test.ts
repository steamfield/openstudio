/** The accepted plan is one replacement edit, with its provenance and agency credit. */
import { expect, it } from 'vitest';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { assistantTools, WONT_EXPOSE } from '../assistant/tools';
import { importDelimited } from '../document';
import { pendingTableProject, tableProject } from '../new-chart';
import { replaceSource } from '../project';
import { checkDataOrigin } from '../project-format/data-origin';
import type { DataOrigin } from '../project-format/types';
import { builtInTheme } from '../theme/built-in';
import { operations } from './registry';

const imported = importDelimited(
  'State,Rent\nIllinois,1200\nIowa,900',
  (() => {
    let next = 0;
    return () => `rent-${++next}`;
  })(),
);
const mapping = {};
const origin: DataOrigin = {
  kind: 'opendata',
  title: 'Rent by state',
  datasets: ['hud/fair-market-rents'],
  sql: 'SELECT State, Rent FROM "hud/fair-market-rents"',
  params: [],
  retrievedAt: '2026-12-02T09:30:00Z',
  url: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
};
const credit = { text: 'U.S. Department of Housing and Urban Development', href: origin.url };
const input = { imported, mapping, origin, credit };

it('replaces the complete pending table and sets provenance and linked credit in one result', () => {
  const theme = builtInTheme('broadsheet');
  if (!theme) throw new Error('Expected the built-in Broadsheet theme.');
  const before = pendingTableProject('HUD Fair Market Rents', theme);
  const snapshot = structuredClone(before);
  const replaced = tableProject(imported, theme);
  expectEdit(
    before,
    { name: 'data.importOpenData', input },
    {
      ...replaced,
      dataOrigin: origin,
      spec: {
        ...replaced.spec,
        chrome: { ...replaced.spec.chrome, title: before.spec.chrome?.title, source: credit },
      },
    },
    'Use OpenData data',
  );
  expect(before).toEqual(snapshot);
});

it('matches data.replaceData on an existing table with the same mapping and input', () => {
  const before = tableProject(importDelimited('Place,Amount\nOld,1'));
  const mapped = { Place: 'State', Amount: 'Rent' };
  const replaced = run(before, 'data.replaceData', { imported, mapping: mapped });
  if (!replaced.ok) throw new Error(replaced.message);
  expectEdit(
    before,
    { name: 'data.importOpenData', input: { ...input, mapping: mapped } },
    {
      ...replaced.project,
      dataOrigin: origin,
      spec: {
        ...replaced.project.spec,
        chrome: { ...replaced.project.spec.chrome, source: credit },
      },
    },
    'Use OpenData data',
  );
});

it('refuses an invalid origin with the exact checkDataOrigin message', () => {
  const badOrigin = { ...origin, retrievedAt: 'yesterday' };
  const message =
    'The project\'s "dataOrigin.retrievedAt" field must be a date and time such as 2026-12-02T09:30:00Z.';
  expect(() => checkDataOrigin(badOrigin)).toThrow(message);
  expect(
    run(pendingTableProject('Rent'), 'data.importOpenData', { ...input, origin: badOrigin }),
  ).toEqual({ ok: false, reason: 'refused', message });
});

it.each([
  [
    'an unknown origin kind',
    { ...input, origin: { ...origin, kind: 'upload' } },
    `The project's "dataOrigin.kind" field must be 'opendata'.`,
  ],
  [
    'a missing origin',
    { imported, mapping, credit },
    `The project's "dataOrigin" field must be an object.`,
  ],
])('refuses %s with the provenance checker message', (_name, invalid, message) => {
  expect(run(pendingTableProject('Rent'), 'data.importOpenData', invalid)).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});

it.each([
  ['a non-object input', null, '“imported” must be an object.'],
  ['a missing credit', { imported, mapping, origin }, '“credit.text” must be text.'],
  [
    'a non-text credit',
    { ...input, credit: { text: 42, href: credit.href } },
    '“credit.text” must be text.',
  ],
  [
    'an empty credit text',
    { ...input, credit: { ...credit, text: '' } },
    '“credit.text” must be non-empty text.',
  ],
  [
    'a whitespace credit link',
    { ...input, credit: { ...credit, href: ' ' } },
    '“credit.href” must be non-empty text.',
  ],
  ['a missing mapping', { imported, origin, credit }, '“mapping” must be an object.'],
  [
    'malformed imported rows',
    { ...input, imported: { ...imported, rows: false } },
    '“imported.rows” must be a list of row objects.',
  ],
  [
    'an unknown imported field type',
    { ...input, imported: { ...imported, fields: { Rent: 'currency' } } },
    '“imported.fields.Rent” must be one of text, number, date.',
  ],
])('refuses %s before running', (_name, invalid, message) => {
  expect(run(pendingTableProject('Rent'), 'data.importOpenData', invalid)).toEqual({
    ok: false,
    reason: 'input',
    message,
  });
});

it('data.replaceData clears earlier provenance while preserving the rest of the replacement', () => {
  const before = pendingTableProject('Rent');
  expectEdit(
    { ...before, dataOrigin: origin },
    { name: 'data.replaceData', input: { imported, mapping } },
    replaceSource(before, imported, mapping),
    'Replace data',
  );
});

it('registers the import for editor commands and deliberately excludes it from model tools', () => {
  expect(operations['data.importOpenData'].name).toBe('data.importOpenData');
  expect(WONT_EXPOSE).toContain('data.importOpenData');
  expect(assistantTools().map((tool) => tool.operation)).not.toContain('data.importOpenData');
});
