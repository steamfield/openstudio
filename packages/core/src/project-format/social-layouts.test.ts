/** Saving and reading size layouts: version 5 only while one exists, and every malformed field refused. */

import { describe, expect, it } from 'vitest';
import { applyOk } from '../../test/fixtures/operation-assertions';
import { v1Fixture } from '../../test/fixtures/v1-fixtures';
import { chartProject } from '../../test/generate/charts';
import { monthlyRates, springSequence } from '../../test/generate/sequence';
import { ProjectFormatError } from '../errors';
import {
  applied,
  LINKEDIN,
  moveNote,
  notedChart,
  PORTRAIT,
  placeLegend,
} from '../operations/social-layout.test-support';
import { parseProject, projectFileText, type StudioProject, serializeProject } from '../project';
import { chartOf } from '../spec-kind';

/** Portrait keeps note-1 and the legend; LinkedIn keeps note-2. */
function placedChart(): StudioProject {
  return applied(notedChart(), [
    moveNote(PORTRAIT, 'note-1', 8, -16),
    placeLegend(PORTRAIT, 'bottom'),
    moveNote(LINKEDIN, 'note-2', 0, 0),
  ]);
}

/** The saved envelope of `project`, parsed back into plain JSON for editing. */
function savedJson(project: StudioProject): Record<string, unknown> {
  return JSON.parse(serializeProject(project));
}

/** The error `parseProject` throws for `value`; fails the test when it accepts the value. */
function refusalOf(value: unknown): Error {
  try {
    parseProject(typeof value === 'string' ? value : JSON.stringify(value));
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error('parseProject accepted the value.');
}

describe('saving size layouts', () => {
  it.each([
    ['compact', serializeProject],
    ['folder', projectFileText],
  ])('round-trips a chart with layouts through %s text at version 5', (_writer, write) => {
    const project = placedChart();
    const text = write(project);
    expect(JSON.parse(text)).toMatchObject({ version: 5, socialLayouts: project.socialLayouts });
    expect(parseProject(text)).toEqual(parseProject(serializeProject(project)));
    expect(parseProject(text).socialLayouts).toEqual(project.socialLayouts);
  });

  it('loads an earlier built-in display name using the current catalog label', () => {
    const chart = placedChart();
    const text = serializeProject(chart).replace(PORTRAIT.name, 'Instagram feed portrait');
    expect(parseProject(text).socialLayouts).toEqual(chart.socialLayouts);
  });

  it('returns to version 2 after the last reset', () => {
    const reset = applyOk(placedChart(), 'social.reset', { targetId: PORTRAIT.id, field: 'all' });
    const cleared = applyOk(reset.project, 'social.reset', { targetId: LINKEDIN.id, field: 'all' });
    const saved = savedJson(cleared.project);
    expect(saved.version).toBe(2);
    expect(Object.hasOwn(saved, 'socialLayouts')).toBe(false);
  });

  it('returns a timed sequence to version 4 after the last reset', () => {
    const noted = applyOk(monthlyRates(), 'annotation.add', {
      draft: { kind: 'text', axis: 'y', x: '2024-04-01', y: '45', text: 'April low' },
    }).project;
    const [note] = chartOf(noted.spec)?.annotations ?? [];
    const sequenced = applied(noted, [
      { name: 'sequence.set', input: { sequence: springSequence() } },
      moveNote(PORTRAIT, note.id!, 4, 4),
    ]);
    expect(savedJson(sequenced).version).toBe(5);
    const cleared = applyOk(sequenced, 'social.reset', { targetId: PORTRAIT.id, field: 'all' });
    expect(savedJson(cleared.project).version).toBe(4);
  });
});

describe('reading size layouts', () => {
  it.each([2, 3, 4])('refuses size layouts in a version %i envelope', (version) => {
    const error = refusalOf({ ...savedJson(placedChart()), version });
    expect(error).toEqual(
      new ProjectFormatError(
        `Size layouts need project format version 5, but this project is saved as version ${version}.`,
      ),
    );
  });

  it('refuses size layouts in a version 1 envelope', () => {
    const error = refusalOf({ ...v1Fixture('line').value, socialLayouts: [] });
    expect(error).toEqual(
      new ProjectFormatError(
        'Size layouts need project format version 5, but this project is saved as version 1.',
      ),
    );
  });

  const portrait = { ...PORTRAIT };
  const note = { annotationId: 'note-1', dx: 8, dy: -16 };
  it.each([
    [
      'no layouts',
      undefined,
      `The project's "socialLayouts" field must be a nonempty list of size layouts.`,
    ],
    [
      'an empty list',
      [],
      `The project's "socialLayouts" field must be a nonempty list of size layouts.`,
    ],
    ['null', null, `The project's "socialLayouts" field must be a nonempty list of size layouts.`],
    [
      'a layout without a target',
      [{ legendPosition: 'top' }],
      'Each saved size layout needs a target and at least one change.',
    ],
    [
      'an unknown layout field',
      [{ target: portrait, legendPosition: 'top', scale: 2 }],
      'Each saved size layout needs a target and at least one change.',
    ],
    [
      'a layout without changes',
      [{ target: portrait }],
      'The saved layout for “Instagram portrait” has no changes.',
    ],
    [
      'an altered built-in size',
      [{ target: { ...portrait, height: 1351 }, legendPosition: 'top' }],
      'This social size has an invalid or unsupported definition.',
    ],
    [
      'an unknown recipe',
      [{ target: { ...portrait, recipe: 'instagram-portrait-v2' }, legendPosition: 'top' }],
      'This social size has an invalid or unsupported definition.',
    ],
    [
      'a target with an extra field',
      [{ target: { ...portrait, scale: 2 }, legendPosition: 'top' }],
      'This social size has an invalid or unsupported definition.',
    ],
    [
      'a repeated size',
      [
        { target: portrait, legendPosition: 'top' },
        { target: portrait, legendPosition: 'bottom' },
      ],
      '“Instagram portrait” has more than one saved layout.',
    ],
    [
      'an empty note list',
      [{ target: portrait, noteOffsets: [] }],
      'The note positions saved for “Instagram portrait” are invalid.',
    ],
    [
      'a note offset given as text',
      [{ target: portrait, noteOffsets: [{ ...note, dx: '8' }] }],
      'The note positions saved for “Instagram portrait” are invalid.',
    ],
    [
      'a note without an id',
      [{ target: portrait, noteOffsets: [{ ...note, annotationId: '' }] }],
      'The note positions saved for “Instagram portrait” are invalid.',
    ],
    [
      'a note with an extra field',
      [{ target: portrait, noteOffsets: [{ ...note, x: 4 }] }],
      'The note positions saved for “Instagram portrait” are invalid.',
    ],
    [
      'a note outside the frame',
      [{ target: portrait, noteOffsets: [{ ...note, dy: 541 }] }],
      'A note position saved for “Instagram portrait” is outside its 432 by 540 logical frame.',
    ],
    [
      'a repeated note',
      [{ target: portrait, noteOffsets: [note, note] }],
      '“Instagram portrait” saves a position for the note “note-1” more than once.',
    ],
    [
      'an unknown legend position',
      [{ target: portrait, legendPosition: 'middle' }],
      'The legend position saved for “Instagram portrait” is invalid.',
    ],
    [
      'a dangling note',
      [{ target: portrait, noteOffsets: [{ ...note, annotationId: 'gone' }] }],
      '“Instagram portrait” has a saved position for the note “gone”, which is not a text note on this chart.',
    ],
  ])('refuses version 5 with %s', (_case, socialLayouts, message) => {
    const error = refusalOf({ ...savedJson(placedChart()), socialLayouts });
    expect(error).toEqual(new ProjectFormatError(message));
  });

  it('refuses an own __proto__ field in a layout instead of reading it', () => {
    const text = serializeProject(placedChart()).replace(
      '"legendPosition":"bottom"',
      '"legendPosition":"bottom","__proto__":{"legendPosition":"top"}',
    );
    expect(refusalOf(text)).toEqual(
      new ProjectFormatError('Each saved size layout needs a target and at least one change.'),
    );
  });

  it('refuses a saved note whose id the chart repeats, before id repair could rename it', () => {
    const saved = savedJson(placedChart()) as { spec: { annotations: { id: string }[] } };
    const [first, second] = saved.spec.annotations;
    saved.spec.annotations = [first, second, { ...first }];
    expect(refusalOf(saved)).toEqual(
      new ProjectFormatError(
        '“Instagram portrait” has a saved position for the note “note-1”, which is not a text note on this chart.',
      ),
    );
  });

  it('refuses a saved note that is a range on the chart', () => {
    const saved = savedJson(placedChart()) as { spec: { annotations: object[] } };
    saved.spec.annotations[1] = { id: 'note-2', type: 'range', x1: '2020', x2: '2021' };
    expect(refusalOf(saved).message).toBe(
      '“LinkedIn landscape” has a saved position for the note “note-2”, which is not a text note on this chart.',
    );
  });

  it('refuses size layouts on a table', () => {
    const table = savedJson(chartProject('table'));
    const error = refusalOf({
      ...table,
      version: 5,
      socialLayouts: [{ target: PORTRAIT, legendPosition: 'top' }],
    });
    expect(error).toEqual(new ProjectFormatError('Only charts can keep size layouts.'));
  });

  it('reads blocked choices so they can be reset', () => {
    const saved = savedJson(placedChart()) as { spec: Record<string, unknown> };
    saved.spec.overrides = { medium: { annotations: [], legend: { position: 'top' } } };
    expect(parseProject(JSON.stringify(saved)).socialLayouts).toEqual(placedChart().socialLayouts);
  });

  it('reads exactly 32 sizes and refuses 33', () => {
    const sizes = Array.from({ length: 33 }, (_, index) => ({
      target: {
        id: `custom:00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        name: `Size ${index}`,
        width: 1080,
        height: 1080,
        recipe: 'custom-v1',
      },
      legendPosition: 'top',
    }));
    const saved = savedJson(placedChart());
    expect(
      parseProject(JSON.stringify({ ...saved, socialLayouts: sizes.slice(0, 32) })).socialLayouts,
    ).toHaveLength(32);
    expect(refusalOf({ ...saved, socialLayouts: sizes })).toEqual(
      new ProjectFormatError('A chart can keep changes for up to 32 sizes.'),
    );
  });

  it('reads exactly 256 note positions for one size and refuses 257', () => {
    const saved = savedJson(placedChart()) as { spec: { annotations: object[] } };
    const [template] = saved.spec.annotations;
    saved.spec.annotations = Array.from({ length: 257 }, (_, index) => ({
      ...template,
      id: `n${index}`,
    }));
    const offsets = saved.spec.annotations.map((_, index) => ({
      annotationId: `n${index}`,
      dx: 1,
      dy: 1,
    }));
    const layouts = (count: number) => [{ target: PORTRAIT, noteOffsets: offsets.slice(0, count) }];
    expect(
      parseProject(JSON.stringify({ ...saved, socialLayouts: layouts(256) })).socialLayouts?.[0]
        .noteOffsets,
    ).toHaveLength(256);
    expect(refusalOf({ ...saved, socialLayouts: layouts(257) })).toEqual(
      new ProjectFormatError('“Instagram portrait” can keep up to 256 note positions.'),
    );
  });
});
