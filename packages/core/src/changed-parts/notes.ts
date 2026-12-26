/** A chart's notes by id: annotations at every width, and a map's callouts. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { withAnnotationIds } from '../project-format/annotation-ids';
import { isPlainObject } from '../project-format/fields';
import { chartOf, mapOf, type SupportedSpec } from '../spec-kind';
import { notePart } from './names';
import type { Setting } from './settings';

interface PlacedNote {
  id: string;
  /** Where the note is drawn from: the chart itself, or the width that replaces its notes. */
  list: string;
  note: object;
}

function chartNotes(spec: ChartSpec): PlacedNote[] {
  // A note without an id gets the one opening the file would give it, from its position.
  const chart = withAnnotationIds(spec);
  const lists = [
    ['annotations', chart.annotations] as const,
    ...Object.entries(chart.overrides ?? {}).map(
      ([width, override]) => [`overrides.${width}`, override?.annotations] as const,
    ),
  ];
  return lists.flatMap(([list, notes]) =>
    (notes ?? []).map((note) => ({ id: note.id ?? '', list, note })),
  );
}

function notesOf(spec: SupportedSpec): PlacedNote[] {
  const chart = chartOf(spec);
  if (chart) return chartNotes(chart);
  return (mapOf(spec)?.callouts ?? []).map((note) => ({ id: note.id, list: 'callouts', note }));
}

/**
 * Each note as a part of its own. The order of the notes is not a setting.
 * @throws {ProjectFormatError} When an annotation list is malformed.
 */
export function noteSettings(spec: SupportedSpec): Setting[] {
  return notesOf(spec).map(({ id, list, note }) => ({
    part: notePart(id),
    path: `spec.${list}`,
    value: note,
  }));
}

function textOf(note: object): string {
  if (!isPlainObject(note)) return '';
  const text = note.type === 'range' || note.type === 'refline' ? note.label : note.text;
  return typeof text === 'string' ? text : '';
}

/** The notes on a chart: each one's text by its id, empty for a note that has none. */
export type NoteTexts = ReadonlyMap<string, string>;

/**
 * The texts of a chart's notes, for {@link describeParts} to quote.
 * @throws {ProjectFormatError} When an annotation list is malformed.
 */
export function noteTexts(spec: SupportedSpec): NoteTexts {
  // A width's copy of a note comes later in the list, and the chart's own text is the one to quote.
  return new Map(
    notesOf(spec)
      .reverse()
      .map(({ id, note }) => [id, textOf(note)]),
  );
}
