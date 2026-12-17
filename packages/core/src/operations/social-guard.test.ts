/** Shared changes that would lose saved size choices, and size changes that touch shared fields. */

import { describe, expect, it } from 'vitest';
import { applyOk, run } from '../../test/fixtures/operation-assertions';
import type { StudioProject } from '../project';
import { chartOf } from '../spec-kind';
import type { ThemeInput } from '../theme/types';
import { applyOperation, applyOperations } from './apply';
import { checkSocialChange, SocialLossError, socialResets } from './social-guard';
import {
  applied,
  LINKEDIN,
  moveNote,
  notedChart,
  PORTRAIT,
  placeLegend,
} from './social-layout.test-support';

const context = { now: () => 0, newId: () => 'id-1' };

/** Portrait keeps note-1 and the legend; LinkedIn keeps note-1 and note-2. */
function placedChart(): StudioProject {
  return applied(notedChart(), [
    moveNote(PORTRAIT, 'note-1', 8, -16),
    placeLegend(PORTRAIT, 'bottom'),
    moveNote(LINKEDIN, 'note-1', 2, 2),
    moveNote(LINKEDIN, 'note-2', 3, 3),
  ]);
}

const REMOVE_NOTE_1 = { name: 'annotation.remove', input: { ref: 'annotation:note-1' } } as const;

describe('shared changes that would lose saved size choices', () => {
  it('refuses deleting a placed note, naming every size and carrying the exact losses', () => {
    const result = applyOperation(placedChart(), REMOVE_NOTE_1, context);
    expect(result).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'This change would remove saved positions on “Instagram portrait” and “LinkedIn landscape”. Reset them first, then try again.',
    });
    const cause = !result.ok && result.cause;
    expect(cause).toBeInstanceOf(SocialLossError);
    expect((cause as SocialLossError).losses).toEqual([
      { target: PORTRAIT, noteOffsets: [{ annotationId: 'note-1', dx: 8, dy: -16 }] },
      { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 2, dy: 2 }] },
    ]);
  });

  it('deletes the note and its positions as one change after the resets it named', () => {
    const project = placedChart();
    const refusal = applyOperation(project, REMOVE_NOTE_1, context);
    const losses = (!refusal.ok && (refusal.cause as SocialLossError).losses) || [];
    const removed = applyOk(
      applied(project, socialResets(losses)),
      REMOVE_NOTE_1.name,
      REMOVE_NOTE_1.input,
    );
    expect(
      applyOperations(project, [...socialResets(losses), REMOVE_NOTE_1], context, removed.label),
    ).toEqual({
      ok: true,
      label: 'Remove the note “A new law takes effect”',
      project: {
        ...removed.project,
        socialLayouts: [
          { target: PORTRAIT, legendPosition: 'bottom' },
          { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-2', dx: 3, dy: 3 }] },
        ],
      },
    });
  });

  it('leaves the note and its positions when a later call in the batch fails', () => {
    const project = placedChart();
    const before = structuredClone(project);
    const losses = [
      { target: PORTRAIT, noteOffsets: [{ annotationId: 'note-1', dx: 8, dy: -16 }] },
    ];
    expect(
      applyOperations(project, [...socialResets(losses), REMOVE_NOTE_1], context),
    ).toMatchObject({ ok: false, reason: 'refused' });
    expect(project).toEqual(before);
  });

  it('refuses turning the chart into a table, naming every size', () => {
    expect(run(placedChart(), 'chartType.choose', { type: 'table' })).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'This change would remove saved positions on “Instagram portrait” and “LinkedIn landscape”. Reset them first, then try again.',
    });
  });

  it('refuses a JSON replacement that reuses an ID on a different anchor', () => {
    const project = placedChart();
    const spec = chartOf(project.spec)!;
    const [first, second] = spec.annotations!;
    const result = applyOperation(
      project,
      {
        name: 'document.replaceSpec',
        input: {
          spec: { ...spec, annotations: [{ ...first, y: 9999, text: 'New event' }, second] },
        },
      },
      context,
    );
    expect(!result.ok && result.reason).toBe('refused');
    expect(!result.ok && (result.cause as SocialLossError).losses).toEqual([
      { target: PORTRAIT, noteOffsets: [{ annotationId: 'note-1', dx: 8, dy: -16 }] },
      { target: LINKEDIN, noteOffsets: [{ annotationId: 'note-1', dx: 2, dy: 2 }] },
    ]);
  });

  it('keeps every saved position when the notes are reordered', () => {
    const project = placedChart();
    const spec = chartOf(project.spec)!;
    const [note1, note2] = spec.annotations!;
    const reordered = applyOk(project, 'document.replaceSpec', {
      spec: { ...spec, annotations: [note2, note1] },
    }).project;
    expect(reordered.socialLayouts).toEqual(project.socialLayouts);
  });
});

describe('size changes and shared fields', () => {
  const herald: ThemeInput = {
    id: 'herald',
    name: 'Herald',
    config: { fonts: { family: 'Herald' } },
    footer: { attribution: false },
  };

  it('keeps the shared theme and its library reference', () => {
    const themed = applyOk(notedChart(), 'theme.apply', { theme: herald }).project;
    const placed = applyOk(
      themed,
      'social.setNoteOffset',
      moveNote(PORTRAIT, 'note-1', 1, 1).input,
    );
    expect(placed.project).toEqual({
      ...themed,
      socialLayouts: [
        { target: PORTRAIT, noteOffsets: [{ annotationId: 'note-1', dx: 1, dy: 1 }] },
      ],
    });
    expect(placed.project.theme).toEqual({ ref: { id: 'herald', name: 'Herald' } });
  });

  it('treats a size change that rewrites a shared field as a bug', () => {
    const before = notedChart();
    const after = { ...before, theme: { darkMode: 'force' } };
    expect(() => checkSocialChange('social.setNoteOffset', before, after)).toThrow(
      'social.setNoteOffset changed theme; size operations write only socialLayouts.',
    );
  });
});
