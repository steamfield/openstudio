/** Deriving one size's spec from the shared chart, and the saved choices a shared change would lose. */

import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { applyOk } from '../test/fixtures/operation-assertions';
import { chartProject } from '../test/generate/charts';
import { ProjectFormatError } from './errors';
import {
  applied,
  LINKEDIN,
  moveNote,
  notedChart,
  PORTRAIT,
  placeLegend,
} from './operations/social-layout.test-support';
import { type StudioProject, updateSpec } from './project';
import { resolveSocialSpec, type SocialLayout, socialLosses } from './social-layout';
import type { SocialTarget } from './social-sizes';
import { chartOf } from './spec-kind';

function chart(project: StudioProject): ChartSpec {
  const spec = chartOf(project.spec);
  if (!spec) throw new Error('Expected a chart.');
  return spec;
}

/** `project` after a global JSON edit, the way Edit the JSON sends it. */
function editedGlobally(project: StudioProject, edit: (spec: ChartSpec) => ChartSpec) {
  return applyOk(project, 'document.replaceSpec', { spec: edit(chart(project)) }).project;
}

function layoutOf(project: StudioProject, target: SocialTarget): SocialLayout {
  const layout = project.socialLayouts?.find((saved) => saved.target.id === target.id);
  if (!layout) throw new Error(`No layout for ${target.name}.`);
  return layout;
}

function withOffset(note: Annotation, dx: number, dy: number): Annotation {
  return { ...note, offset: { dx, dy } } as Annotation;
}

/** The noted chart with note-1 offset (3, 5) and the legend on the right, set globally. */
function sharedChart(): StudioProject {
  return editedGlobally(notedChart(), (spec) => ({
    ...spec,
    annotations: [withOffset(spec.annotations![0], 3, 5), spec.annotations![1]],
    legend: { position: 'right' },
  }));
}

describe('resolveSocialSpec', () => {
  it('walks the two-size example: local choices stay local through a later global move and a reset', () => {
    // One flow: the global move and the reset each act on the layouts the earlier steps saved.
    const shared = sharedChart();
    const [note1, note2] = chart(shared).annotations!;
    let project = applied(shared, [
      moveNote(PORTRAIT, 'note-1', 8, -16),
      placeLegend(PORTRAIT, 'bottom'),
      placeLegend(LINKEDIN, 'auto'),
    ]);
    const before = structuredClone(project.spec);

    expect(resolveSocialSpec(project.spec, layoutOf(project, PORTRAIT))).toEqual({
      ...chart(shared),
      annotations: [withOffset(note1, 8, -16), note2],
      legend: { position: 'bottom' },
    });
    expect(resolveSocialSpec(project.spec, layoutOf(project, LINKEDIN))).toEqual({
      ...chart(shared),
      legend: {},
    });
    expect(project.spec).toEqual(before);

    project = editedGlobally(project, (spec) => ({
      ...spec,
      annotations: [withOffset(note1, -4, 2), note2],
    }));
    expect(resolveSocialSpec(project.spec, layoutOf(project, PORTRAIT))).toMatchObject({
      annotations: [withOffset(note1, 8, -16), note2],
    });

    project = applyOk(project, 'social.reset', {
      targetId: PORTRAIT.id,
      field: 'note',
      annotationId: 'note-1',
    }).project;
    expect(resolveSocialSpec(project.spec, layoutOf(project, PORTRAIT))).toEqual({
      ...chart(project),
      annotations: [withOffset(note1, -4, 2), note2],
      legend: { position: 'bottom' },
    });
  });

  it('pins a saved zero offset instead of inheriting the shared one', () => {
    const project = applied(sharedChart(), [moveNote(PORTRAIT, 'note-1', 0, 0)]);
    const [note1, note2] = chart(project).annotations!;
    expect(resolveSocialSpec(project.spec, layoutOf(project, PORTRAIT))).toEqual({
      ...chart(project),
      annotations: [withOffset(note1, 0, 0), note2],
    });
  });

  it('finds a saved note by id after the shared notes are reordered', () => {
    const placed = applied(notedChart(), [moveNote(PORTRAIT, 'note-1', 12, 6)]);
    const [note1, note2] = chart(placed).annotations!;
    const reordered = editedGlobally(placed, (spec) => ({ ...spec, annotations: [note2, note1] }));
    expect(resolveSocialSpec(reordered.spec, layoutOf(reordered, PORTRAIT))).toEqual({
      ...chart(reordered),
      annotations: [note2, withOffset(note1, 12, 6)],
    });
  });

  it("refuses notes the size's responsive note list would hide, and leaves a wider size drawing", () => {
    const placed = applied(notedChart(), [
      moveNote(PORTRAIT, 'note-1', 8, -16),
      moveNote(LINKEDIN, 'note-1', 4, 4),
    ]);
    const responsive = editedGlobally(placed, (spec) => ({
      ...spec,
      overrides: { medium: { annotations: [] } },
    }));
    expect(() => resolveSocialSpec(responsive.spec, layoutOf(responsive, PORTRAIT))).toThrow(
      new ProjectFormatError(
        "Notes on “Instagram portrait” follow the chart's medium-width note list, so this size can't move them. Reset its note positions or edit the notes globally.",
      ),
    );
    expect(resolveSocialSpec(responsive.spec, layoutOf(responsive, LINKEDIN))).toMatchObject({
      annotations: [withOffset(chart(responsive).annotations![0], 4, 4), expect.anything()],
    });
  });

  it.each([
    ['top', true],
    ['bottom', false],
  ] as const)(
    'with a responsive legend position %s, refuses a different saved position: %s',
    (responsivePosition, refused) => {
      const placed = applied(notedChart(), [placeLegend(PORTRAIT, 'bottom')]);
      const responsive = editedGlobally(placed, (spec) => ({
        ...spec,
        overrides: { medium: { legend: { position: responsivePosition } } },
      }));
      const resolve = () => resolveSocialSpec(responsive.spec, layoutOf(responsive, PORTRAIT));
      if (refused)
        expect(resolve).toThrow(
          new ProjectFormatError(
            "The legend on “Instagram portrait” follows the chart's medium-width position, so this size can't place it. Reset its legend or change the position globally.",
          ),
        );
      else expect(resolve()).toEqual({ ...chart(responsive), legend: { position: 'bottom' } });
    },
  );

  it('leaves a saved legend position dormant while the legend is hidden globally', () => {
    const placed = applied(notedChart(), [placeLegend(PORTRAIT, 'bottom')]);
    const hidden = applyOk(placed, 'legend.setShown', { choice: 'off' }).project;
    expect(hidden.socialLayouts).toEqual(placed.socialLayouts);
    expect(resolveSocialSpec(hidden.spec, layoutOf(hidden, PORTRAIT))).toEqual(chart(hidden));
  });

  it('refuses a saved note that is not a text note on the chart', () => {
    const layout: SocialLayout = {
      target: PORTRAIT,
      noteOffsets: [{ annotationId: 'gone', dx: 1, dy: 1 }],
    };
    expect(() => resolveSocialSpec(notedChart().spec, layout)).toThrow(
      new ProjectFormatError(
        '“Instagram portrait” has a saved position for the note “gone”, which is not a text note on this chart.',
      ),
    );
  });

  it('refuses a table', () => {
    const layout: SocialLayout = { target: PORTRAIT, legendPosition: 'top' };
    expect(() => resolveSocialSpec(chartProject('table').spec, layout)).toThrow(
      new ProjectFormatError('Only charts can keep size layouts.'),
    );
  });
});

describe('socialLosses', () => {
  /** Portrait keeps note-1 and the legend; LinkedIn keeps note-1 and note-2. */
  function placedChart(): StudioProject {
    return applied(notedChart(), [
      moveNote(PORTRAIT, 'note-1', 8, -16),
      placeLegend(PORTRAIT, 'bottom'),
      moveNote(LINKEDIN, 'note-1', 2, 2),
      moveNote(LINKEDIN, 'note-2', 3, 3),
    ]);
  }

  function withNotes(project: StudioProject, annotations: Annotation[]): StudioProject {
    return updateSpec(project, { ...chart(project), annotations });
  }

  it("reports a deleted note's saved positions on every size, and nothing else", () => {
    const before = placedChart();
    const after = withNotes(before, [chart(before).annotations![1]]);
    expect(socialLosses(before, after)).toEqual([
      { target: PORTRAIT, noteOffsets: [{ annotationId: 'note-1', dx: 8, dy: -16 }] },
      { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 2, dy: 2 }] },
    ]);
  });

  it('loses nothing when notes are reordered and their text edited', () => {
    const before = placedChart();
    const [note1, note2] = chart(before).annotations!;
    const after = withNotes(before, [{ ...note2, text: 'Edited' } as Annotation, note1]);
    expect(socialLosses(before, after)).toEqual([]);
  });

  it('reports a note that keeps its id but becomes a range', () => {
    const before = placedChart();
    const [, note2] = chart(before).annotations!;
    const range = { id: 'note-1', type: 'range', x1: '2020', x2: '2021' } as Annotation;
    expect(socialLosses(before, withNotes(before, [range, note2]))).toEqual([
      { target: PORTRAIT, noteOffsets: [{ annotationId: 'note-1', dx: 8, dy: -16 }] },
      { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 2, dy: 2 }] },
    ]);
  });

  it('reports every saved choice when the chart becomes a table', () => {
    const before = placedChart();
    const after = { ...before, spec: chartProject('table').spec };
    expect(socialLosses(before, after)).toEqual(before.socialLayouts);
  });

  it('reports every saved choice a replacement project does not bring', () => {
    const before = placedChart();
    const { socialLayouts: _dropped, ...replacement } = before;
    expect(socialLosses(before, replacement)).toEqual(before.socialLayouts);
  });
});
