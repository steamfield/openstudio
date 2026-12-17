/**
 * Size-specific placement: move one note or the legend on one named target, or reset what a
 * target saved. These write only `project.socialLayouts`; `applyOperation` refuses any `social.*`
 * result that changes another field.
 */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { StudioProject } from '../project';
import { MAX_NOTE_OFFSETS, MAX_SOCIAL_LAYOUTS } from '../project-format/social-layouts';
import { requireRefineOperation } from '../refine/controls';
import {
  legendConflict,
  legendDormant,
  noteConflict,
  type SocialLayout,
  textNoteOf,
} from '../social-layout';
import type { SocialTarget } from '../social-sizes';
import { chartOf } from '../spec-kind';
import { callInput, defineOperation } from './define';
import {
  type LegendPositionInput,
  type NoteOffsetInput,
  type ResetInput,
  readLegendPositionInput,
  readNoteOffsetInput,
  readResetInput,
} from './social-layout-input';
import { type AnyOperationDef, OperationRefusedError } from './types';

/** The saved layout for `targetId`, or undefined. */
function layoutFor(project: StudioProject, targetId: string): SocialLayout | undefined {
  return project.socialLayouts?.find(({ target }) => target.id === targetId);
}

/** The display name saved for `targetId`, which labels name; the id when nothing is saved. */
function savedName(project: StudioProject, targetId: string): string {
  return layoutFor(project, targetId)?.target.name ?? targetId;
}

/**
 * The chart a setter edits, after checking the given snapshot agrees with the saved one.
 * @throws {OperationRefusedError} When the project is not a chart, or the target's saved snapshot
 * differs from the one given.
 */
function editableChart(project: StudioProject, target: SocialTarget): ChartSpec {
  const chart = chartOf(project.spec);
  if (!chart)
    throw new OperationRefusedError('Size layouts apply to charts. Choose a chart type first.');
  const saved = layoutFor(project, target.id)?.target;
  if (
    saved &&
    (Object.keys(saved) as (keyof SocialTarget)[]).some((key) => saved[key] !== target[key])
  )
    throw new OperationRefusedError(
      `“${saved.name}” is saved on this chart with a different definition. Reset it before using this size.`,
    );
  return chart;
}

/**
 * `project` with `layout` in place of the saved layout for its target, or appended.
 * @throws {OperationRefusedError} When appending would pass `MAX_SOCIAL_LAYOUTS`.
 */
function withLayout(project: StudioProject, layout: SocialLayout): StudioProject {
  const layouts = project.socialLayouts ?? [];
  const index = layouts.findIndex(({ target }) => target.id === layout.target.id);
  if (index === -1 && layouts.length >= MAX_SOCIAL_LAYOUTS)
    throw new OperationRefusedError(
      `A chart can keep changes for up to ${MAX_SOCIAL_LAYOUTS} sizes. Reset one first.`,
    );
  const next = index === -1 ? [...layouts, layout] : layouts.with(index, layout);
  return { ...project, socialLayouts: next };
}

/** `project` with the saved layout for `targetId` replaced by `layout`, or removed when undefined, dropping an empty list. */
function replacedLayout(
  project: StudioProject,
  targetId: string,
  layout: SocialLayout | undefined,
): StudioProject {
  const next = (project.socialLayouts ?? []).flatMap((saved) =>
    saved.target.id === targetId ? (layout ?? []) : saved,
  );
  const { socialLayouts: _old, ...rest } = project;
  return next.length ? { ...rest, socialLayouts: next } : rest;
}

/** `layout` without one field, or undefined when nothing else is saved. */
function withoutField(
  layout: SocialLayout,
  field: 'noteOffsets' | 'legendPosition',
): SocialLayout | undefined {
  const rest: SocialLayout = { ...layout };
  delete rest[field];
  return rest.noteOffsets === undefined && rest.legendPosition === undefined ? undefined : rest;
}

/**
 * Saves one note's offset for one target.
 * @throws {OperationRefusedError} When the note is not a text note on the chart, the target's
 * breakpoint replaces the note list, or a limit would be passed.
 */
function setNoteOffset(project: StudioProject, input: NoteOffsetInput): StudioProject {
  const { target, annotationId, dx, dy } = input;
  const chart = editableChart(project, target);
  if (!textNoteOf(chart, annotationId))
    throw new OperationRefusedError(`There is no text note “${annotationId}” on this chart.`);
  const conflict = noteConflict(chart, target);
  if (conflict) throw new OperationRefusedError(conflict);
  const saved = layoutFor(project, target.id) ?? { target };
  const offsets = saved.noteOffsets ?? [];
  const index = offsets.findIndex((offset) => offset.annotationId === annotationId);
  if (index !== -1 && offsets[index].dx === dx && offsets[index].dy === dy) return project;
  if (index === -1 && offsets.length >= MAX_NOTE_OFFSETS)
    throw new OperationRefusedError(
      `“${saved.target.name}” can keep up to ${MAX_NOTE_OFFSETS} note positions. Reset one first.`,
    );
  const offset = { annotationId, dx, dy };
  const noteOffsets = index === -1 ? [...offsets, offset] : offsets.with(index, offset);
  return withLayout(project, { ...saved, noteOffsets });
}

/**
 * Saves the legend position for one target.
 * @throws {OperationRefusedError} When the chart type has no legend position, the legend is
 * hidden at that size, or the target's breakpoint sets a different position.
 */
function setLegendPosition(project: StudioProject, input: LegendPositionInput): StudioProject {
  const { target, position } = input;
  const chart = editableChart(project, target);
  requireRefineOperation(project, 'legend.setPosition');
  if (legendDormant(chart, target))
    throw new OperationRefusedError(
      `Legend hidden globally. Show the legend before placing it on “${target.name}”.`,
    );
  const conflict = legendConflict(chart, target, position);
  if (conflict) throw new OperationRefusedError(conflict);
  const saved = layoutFor(project, target.id) ?? { target };
  if (saved.legendPosition === position) return project;
  return withLayout(project, { ...saved, legendPosition: position });
}

/**
 * Removes one saved choice, or everything, for a target.
 * @throws {OperationRefusedError} When the target or the field has nothing saved.
 */
function reset(project: StudioProject, input: ResetInput): StudioProject {
  const saved = layoutFor(project, input.targetId);
  if (!saved) throw new OperationRefusedError('This size has no saved changes on this chart.');
  const { name } = saved.target;
  if (input.field === 'all') return replacedLayout(project, input.targetId, undefined);
  if (input.field === 'legend') {
    if (saved.legendPosition === undefined)
      throw new OperationRefusedError(`“${name}” has no saved legend position.`);
    return replacedLayout(project, input.targetId, withoutField(saved, 'legendPosition'));
  }
  const { annotationId } = input;
  const offsets = saved.noteOffsets ?? [];
  const remaining = offsets.filter((offset) => offset.annotationId !== annotationId);
  if (remaining.length === offsets.length)
    throw new OperationRefusedError(
      `“${name}” has no saved position for the note “${annotationId}”.`,
    );
  const layout = remaining.length
    ? { ...saved, noteOffsets: remaining }
    : withoutField(saved, 'noteOffsets');
  return replacedLayout(project, input.targetId, layout);
}

const RESET_LABELS: Record<ResetInput['field'], (name: string) => string> = {
  note: (name) => `Reset note position on ${name}`,
  legend: (name) => `Reset legend on ${name}`,
  all: (name) => `Reset ${name}`,
};

/**
 * The size-specific operations, in the order the registry lists them. Setters take the complete
 * target snapshot, which must agree with a saved one; labels use the saved display name.
 * @throws Through each operation's parse and run.
 */
export const socialLayoutOperations = [
  defineOperation({
    name: 'social.setNoteOffset',
    callInput: callInput<NoteOffsetInput>(),
    parse: readNoteOffsetInput,
    label: ({ target }) => `Move note on ${target.name}`,
    run: setNoteOffset,
  }),
  defineOperation({
    name: 'social.setLegendPosition',
    callInput: callInput<LegendPositionInput>(),
    parse: readLegendPositionInput,
    label: ({ target }) => `Move legend on ${target.name}`,
    run: setLegendPosition,
  }),
  defineOperation({
    name: 'social.reset',
    callInput: callInput<ResetInput>(),
    parse: readResetInput,
    label: (input, before) => RESET_LABELS[input.field](savedName(before, input.targetId)),
    run: reset,
  }),
] as const satisfies readonly AnyOperationDef[];
