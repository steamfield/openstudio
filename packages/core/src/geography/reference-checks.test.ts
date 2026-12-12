/** `checkGeography`: refusing unknown sets and malformed source and match fields. */
import { describe, expect, it } from 'vitest';
import { ProjectFormatError } from '../errors';
import { parseProject } from '../project';
import { checkGeography } from './reference';
import { attachedProject, BUNDLED } from './reference.test-support';

describe('checkGeography', () => {
  it.each([
    ['a bundled source with no match', { source: { kind: 'bundled', id: 'us-states' } }],
    ['a bundled source with a match', BUNDLED],
    ['an embedded source with no name', { source: { kind: 'embedded' } }],
    ['an embedded source with a name', { source: { kind: 'embedded', name: 'My regions' } }],
    [
      'a match with one column, assignments and ignored places',
      {
        source: { kind: 'bundled', id: 'us-states' },
        match: { columns: ['State'], assign: { Lone: '48' }, ignore: ['Total'] },
      },
    ],
    [
      'a match with two columns',
      {
        source: { kind: 'bundled', id: 'us-counties' },
        match: { columns: ['County', 'State'] },
      },
    ],
  ])('returns %s as it was given', (_name, value) => {
    expect(checkGeography(value)).toEqual(value);
  });

  const source = { kind: 'bundled', id: 'us-states' };
  const columnsRefusal =
    'The project\'s "geography.match.columns" field must list one or two column names.';
  it.each([
    ['a non-object', 'us-states', 'The project\'s "geography" field must be an object.'],
    ['a list', [], 'The project\'s "geography" field must be an object.'],
    ['a missing source', {}, 'The project\'s "geography.source" field must be an object.'],
    [
      'an unknown source kind',
      { source: { kind: 'remote' } },
      'The project\'s "geography.source.kind" field must be "bundled" or "embedded".',
    ],
    [
      'an unknown bundled id',
      { source: { kind: 'bundled', id: 'moon-craters' } },
      'This map uses the geography “moon-craters”, which this version does not have. Update OpenStudio to open it.',
    ],
    [
      'an unknown bundled id longer than 40 characters, cut',
      { source: { kind: 'bundled', id: `regions-${'x'.repeat(40)}` } },
      `This map uses the geography “regions-${'x'.repeat(32)}…”, which this version does not have. Update OpenStudio to open it.`,
    ],
    [
      'a bundled id that is not text',
      { source: { kind: 'bundled', id: 7 } },
      'The project\'s "geography.source.id" field must be text.',
    ],
    ['no match columns', { source, match: { columns: [] } }, columnsRefusal],
    [
      'match columns that are not text',
      { source, match: { columns: ['State', 2] } },
      columnsRefusal,
    ],
    [
      'more than two match columns',
      { source, match: { columns: ['A', 'B', 'C'] } },
      columnsRefusal,
    ],
    [
      'an assignment to something that is not text',
      { source, match: { columns: ['State'], assign: { Texas: 48 } } },
      'The project\'s "geography.match.assign" field must map each place to a feature id.',
    ],
    [
      'ignored places that are not a text list',
      { source, match: { columns: ['State'], ignore: 'Total' } },
      'The project\'s "geography.match.ignore" field must be a list of places.',
    ],
    [
      'an unknown key',
      { source, region: 'us' },
      'The project\'s "geography" field has an unknown key "region".',
    ],
  ])('refuses %s, naming the field', (_name, value, message) => {
    expect(() => checkGeography(value)).toThrow(new ProjectFormatError(message));
  });

  it('refuses a malformed geography when a project file is opened', () => {
    const text = JSON.stringify({
      ...attachedProject(),
      geography: { source: { kind: 'bundled', id: 'moon-craters' } },
    });

    expect(() => parseProject(text)).toThrow(
      new ProjectFormatError(
        'This map uses the geography “moon-craters”, which this version does not have. Update OpenStudio to open it.',
      ),
    );
  });
});

describe('checkGeography: the fields inside source and match', () => {
  const source = { kind: 'bundled', id: 'us-states' };
  it.each([
    [
      'an unknown key in a bundled source',
      { source: { ...source, name: 'States' } },
      'The project\'s "geography.source" field has an unknown key "name".',
    ],
    [
      'an unknown key in an embedded source',
      { source: { kind: 'embedded', id: 'us-states' } },
      'The project\'s "geography.source" field has an unknown key "id".',
    ],
    [
      'an embedded name that is not text',
      { source: { kind: 'embedded', name: 7 } },
      'The project\'s "geography.source.name" field must be text.',
    ],
    [
      'a match that is not an object',
      { source, match: ['State'] },
      'The project\'s "geography.match" field must be an object.',
    ],
    [
      'an unknown key in match',
      { source, match: { columns: ['State'], fuzzy: true } },
      'The project\'s "geography.match" field has an unknown key "fuzzy".',
    ],
    [
      'an assignment that is not an object',
      { source, match: { columns: ['State'], assign: ['48'] } },
      'The project\'s "geography.match.assign" field must map each place to a feature id.',
    ],
  ])('refuses %s, naming the field', (_name, value, message) => {
    expect(() => checkGeography(value)).toThrow(new ProjectFormatError(message));
  });
});
