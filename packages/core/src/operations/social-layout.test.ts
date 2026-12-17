/** The `social.*` operations: what each saves for one size, its undo label, and every refusal. */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { applyOk, expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { chartProject } from '../../test/generate/charts';
import type { StudioProject } from '../project';
import { MAX_NOTE_OFFSETS, MAX_SOCIAL_LAYOUTS } from '../project-format/social-layouts';
import { customSocialTarget } from '../social-sizes';
import { chartOf } from '../spec-kind';
import {
  applied,
  DESK,
  LINKEDIN,
  moveNote,
  notedChart,
  PORTRAIT,
  placeLegend,
  SQUARE,
} from './social-layout.test-support';

function refused(project: StudioProject, call: { name: string; input: unknown }) {
  return run(project, call.name as `${string}.${string}`, call.input);
}

function chart(project: StudioProject): ChartSpec {
  const spec = chartOf(project.spec);
  if (!spec) throw new Error('Expected a chart.');
  return spec;
}

/** `project` with a responsive branch set globally through Edit the JSON. */
function withOverrides(project: StudioProject, overrides: ChartSpec['overrides']): StudioProject {
  return applyOk(project, 'document.replaceSpec', { spec: { ...chart(project), overrides } })
    .project;
}

describe('social.setNoteOffset', () => {
  it('saves one note position for one size, labelled with its name', () => {
    const project = notedChart();
    expectEdit(
      project,
      moveNote(PORTRAIT, 'note-1', 8, -16),
      {
        ...project,
        socialLayouts: [
          { target: PORTRAIT, noteOffsets: [{ annotationId: 'note-1', dx: 8, dy: -16 }] },
        ],
      },
      'Move note on Instagram portrait',
    );
  });

  it('replaces a moved note in place and appends new notes and sizes in the order they were first saved', () => {
    const project = applied(notedChart(), [
      moveNote(PORTRAIT, 'note-1', 8, -16),
      moveNote(LINKEDIN, 'note-1', 1, 1),
      moveNote(PORTRAIT, 'note-2', 4, 4),
      moveNote(PORTRAIT, 'note-1', -2, 0),
    ]);
    expect(project.socialLayouts).toEqual([
      {
        target: PORTRAIT,
        noteOffsets: [
          { annotationId: 'note-1', dx: -2, dy: 0 },
          { annotationId: 'note-2', dx: 4, dy: 4 },
        ],
      },
      { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 1, dy: 1 }] },
    ]);
  });

  it('keeps two sizes with the same pixels apart by id', () => {
    const project = applied(notedChart(), [
      moveNote(SQUARE, 'note-1', 5, 5),
      moveNote(DESK, 'note-1', -5, -5),
    ]);
    expect(project.socialLayouts).toEqual([
      { target: SQUARE, noteOffsets: [{ annotationId: 'note-1', dx: 5, dy: 5 }] },
      { target: DESK, noteOffsets: [{ annotationId: 'note-1', dx: -5, dy: -5 }] },
    ]);
  });

  it('returns the same project when the note is moved to where it already is', () => {
    const project = applied(notedChart(), [moveNote(PORTRAIT, 'note-1', 8, -16)]);
    expect(
      applyOk(project, 'social.setNoteOffset', moveNote(PORTRAIT, 'note-1', 8, -16).input).project,
    ).toBe(project);
  });

  it.each([
    [
      'a note the chart does not have',
      () => notedChart(),
      moveNote(PORTRAIT, 'missing', 1, 1),
      'There is no text note “missing” on this chart.',
    ],
    [
      'a size whose breakpoint replaces the note list',
      () => withOverrides(notedChart(), { medium: { annotations: [] } }),
      moveNote(PORTRAIT, 'note-1', 1, 1),
      "Notes on “Instagram portrait” follow the chart's medium-width note list, so this size can't move them. Reset its note positions or edit the notes globally.",
    ],
    [
      'a size saved with another definition',
      () => applied(notedChart(), [moveNote(DESK, 'note-1', 1, 1)]),
      moveNote(customSocialTarget(DESK.id, 'Desk renamed', 1080, 1080), 'note-1', 2, 2),
      '“Desk square” is saved on this chart with a different definition. Reset it before using this size.',
    ],
    [
      'a table',
      () => chartProject('table'),
      moveNote(PORTRAIT, 'note-1', 1, 1),
      'Size layouts apply to charts. Choose a chart type first.',
    ],
  ])('refuses %s', (_case, start, call, message) => {
    expect(refused(start(), call)).toEqual({ ok: false, reason: 'refused', message });
  });

  it(`refuses a size past the ${MAX_SOCIAL_LAYOUTS}-size limit and accepts the last one`, () => {
    const sizes = Array.from({ length: MAX_SOCIAL_LAYOUTS + 1 }, (_, index) =>
      customSocialTarget(
        `custom:00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        `Size ${index}`,
        1080,
        1080,
      ),
    );
    const full = applied(
      notedChart(),
      sizes.slice(0, MAX_SOCIAL_LAYOUTS).map((size) => moveNote(size, 'note-1', 1, 1)),
    );
    expect(full.socialLayouts).toHaveLength(MAX_SOCIAL_LAYOUTS);
    expect(refused(full, moveNote(sizes[MAX_SOCIAL_LAYOUTS], 'note-1', 1, 1))).toEqual({
      ok: false,
      reason: 'refused',
      message: 'A chart can keep changes for up to 32 sizes. Reset one first.',
    });
  });

  it(`refuses a note past the ${MAX_NOTE_OFFSETS}-note limit and accepts the last one`, () => {
    const base = notedChart();
    const [template] = chart(base).annotations!;
    const annotations = Array.from({ length: MAX_NOTE_OFFSETS + 1 }, (_, index) => ({
      ...template,
      id: `n${index}`,
    }));
    const dense = applyOk(base, 'document.replaceSpec', {
      spec: { ...chart(base), annotations },
    }).project;
    const full = applied(
      dense,
      annotations.slice(0, MAX_NOTE_OFFSETS).map(({ id }) => moveNote(PORTRAIT, id, 1, 1)),
    );
    expect(full.socialLayouts?.[0].noteOffsets).toHaveLength(MAX_NOTE_OFFSETS);
    expect(refused(full, moveNote(PORTRAIT, `n${MAX_NOTE_OFFSETS}`, 1, 1))).toEqual({
      ok: false,
      reason: 'refused',
      message: '“Instagram portrait” can keep up to 256 note positions. Reset one first.',
    });
  });

  it.each([
    [
      { ...moveNote(PORTRAIT, 'note-1', 1, 1).input, target: { ...PORTRAIT, width: 1081 } },
      'target',
    ],
    [
      { ...moveNote(PORTRAIT, 'note-1', 1, 1).input, target: 'builtin:instagram-portrait' },
      'target',
    ],
    [{ ...moveNote(PORTRAIT, 'note-1', 1, 1).input, annotationId: '' }, 'annotationId'],
    [{ ...moveNote(PORTRAIT, 'note-1', 1, 1).input, dx: '4' }, 'dx'],
    [{ ...moveNote(PORTRAIT, 'note-1', 1, 1).input, dy: Number.NaN }, 'dy'],
    [{ ...moveNote(PORTRAIT, 'note-1', 1, 1).input, dx: 433 }, 'dx'],
  ])('rejects %j, naming %s', (input, field) => {
    expectBadInput(notedChart(), 'social.setNoteOffset', input, field);
  });

  it('reports the logical bounds an author can use for a move', () => {
    expect(refused(notedChart(), moveNote(PORTRAIT, 'note-1', 0, 600))).toEqual({
      ok: false,
      reason: 'input',
      message: '“dx” and “dy” must stay inside the 432 by 540 logical frame.',
    });
  });

  it('accepts an offset of exactly the logical frame', () => {
    const project = applied(notedChart(), [moveNote(PORTRAIT, 'note-1', -432, 540)]);
    expect(project.socialLayouts?.[0].noteOffsets).toEqual([
      { annotationId: 'note-1', dx: -432, dy: 540 },
    ]);
  });
});

describe('social.setLegendPosition', () => {
  it.each([
    ['bottom', 'bottom'],
    ['auto', 'auto'],
  ] as const)('saves %s for one size, labelled with its name', (position, saved) => {
    const project = notedChart();
    expectEdit(
      project,
      placeLegend(LINKEDIN, position),
      { ...project, socialLayouts: [{ target: LINKEDIN, legendPosition: saved }] },
      'Move legend on LinkedIn landscape',
    );
  });

  it.each([
    [
      'a legend hidden globally',
      () => applyOk(notedChart(), 'legend.setShown', { choice: 'off' }).project,
      'Legend hidden globally. Show the legend before placing it on “Instagram portrait”.',
    ],
    [
      'a different responsive position at that size',
      () => withOverrides(notedChart(), { medium: { legend: { position: 'top' } } }),
      "The legend on “Instagram portrait” follows the chart's medium-width position, so this size can't place it. Reset its legend or change the position globally.",
    ],
    [
      'a chart type without a legend position',
      () => chartProject('column', { annotations: 1, refine: 0 }),
      'Legend position does not apply to a column chart.',
    ],
  ])('refuses %s', (_case, start, message) => {
    expect(refused(start(), placeLegend(PORTRAIT, 'bottom'))).toEqual({
      ok: false,
      reason: 'refused',
      message,
    });
  });

  it('rejects a position outside the legend choices', () => {
    expectBadInput(
      notedChart(),
      'social.setLegendPosition',
      placeLegend(PORTRAIT, 'middle').input,
      'position',
    );
  });
});

describe('social.reset', () => {
  /** Portrait keeps two notes and the legend; LinkedIn keeps one note. */
  function placedChart(): StudioProject {
    return applied(notedChart(), [
      moveNote(PORTRAIT, 'note-1', 8, -16),
      moveNote(PORTRAIT, 'note-2', 4, 4),
      placeLegend(PORTRAIT, 'bottom'),
      moveNote(LINKEDIN, 'note-1', 1, 1),
    ]);
  }

  it.each([
    [
      { targetId: PORTRAIT.id, field: 'note', annotationId: 'note-1' },
      'Reset note position on Instagram portrait',
      [
        {
          target: PORTRAIT,
          noteOffsets: [{ annotationId: 'note-2', dx: 4, dy: 4 }],
          legendPosition: 'bottom' as const,
        },
        { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 1, dy: 1 }] },
      ],
    ],
    [
      { targetId: PORTRAIT.id, field: 'legend' },
      'Reset legend on Instagram portrait',
      [
        {
          target: PORTRAIT,
          noteOffsets: [
            { annotationId: 'note-1', dx: 8, dy: -16 },
            { annotationId: 'note-2', dx: 4, dy: 4 },
          ],
        },
        { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 1, dy: 1 }] },
      ],
    ],
    [
      { targetId: PORTRAIT.id, field: 'all' },
      'Reset Instagram portrait',
      [{ target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 1, dy: 1 }] }],
    ],
  ])('resets %j, labelled with the saved name', (input, label, socialLayouts) => {
    const project = placedChart();
    expectEdit(project, { name: 'social.reset', input }, { ...project, socialLayouts }, label);
  });

  it("removes a size's entry with its last field, and the whole field with the last size", () => {
    const project = applied(notedChart(), [
      placeLegend(PORTRAIT, 'top'),
      moveNote(LINKEDIN, 'note-1', 1, 1),
    ]);
    const afterLegend = applyOk(project, 'social.reset', {
      targetId: PORTRAIT.id,
      field: 'legend',
    });
    expect(afterLegend.project.socialLayouts).toEqual([
      { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 1, dy: 1 }] },
    ]);
    const afterLast = applyOk(afterLegend.project, 'social.reset', {
      targetId: LINKEDIN.id,
      field: 'note',
      annotationId: 'note-1',
    });
    expect(afterLast.project).toEqual(notedChart());
    expect(Object.hasOwn(afterLast.project, 'socialLayouts')).toBe(false);
  });

  it.each([
    [{ targetId: SQUARE.id, field: 'all' }, 'This size has no saved changes on this chart.'],
    [
      { targetId: LINKEDIN.id, field: 'legend' },
      '“LinkedIn landscape” has no saved legend position.',
    ],
    [
      { targetId: LINKEDIN.id, field: 'note', annotationId: 'note-2' },
      '“LinkedIn landscape” has no saved position for the note “note-2”.',
    ],
  ])('refuses %j with nothing saved', (input, message) => {
    expect(run(placedChart(), 'social.reset', input)).toEqual({
      ok: false,
      reason: 'refused',
      message,
    });
  });

  it.each([
    [{ targetId: PORTRAIT.id, field: 'legend', annotationId: 'note-1' }, 'annotationId'],
    [{ targetId: PORTRAIT.id, field: 'note' }, 'annotationId'],
    [{ targetId: PORTRAIT.id, field: 'size' }, 'field'],
    [{ field: 'all' }, 'targetId'],
  ])('rejects %j, naming %s', (input, field) => {
    expectBadInput(placedChart(), 'social.reset', input, field);
  });
});
