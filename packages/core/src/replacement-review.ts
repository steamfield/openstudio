/** A dry run and a save inspect the same operation result. No candidate is put in history here. */

import { withheldColumns } from './assistant/withheld';
import { lostHighlights } from './chart-types/switch-notice';
import { attachedGeographyOf, coverageSentence, mapDataOf } from './geography/map-data';
import { regionKeyMatch } from './geography/predicates';
import { noteName, offChartNotes } from './opendata/import-consequences';
import { preparationProblem } from './preparation';
import { inspectPublication } from './publication';
import { brokenSteps } from './recipe/broken';
import { KIND_NAMES } from './recipe/labels';
import { renderReport } from './render-report/report';
import { reportSizes } from './render-report/sizes';
import { retainedCredit } from './replace-source';
import { codePart, reviewFields } from './replacement-fields';
import { inspectPlayback, pointNoteReminder, sequenceWithheld } from './sequence';
import { sequenceProblem } from './sequence-problem';
import { chartOf, mapOf } from './spec-kind';
import { totalSelectionNotice } from './table/total-selection';

export { headingChange } from './replacement-fields';

import type { ImportedData } from './document';
import type { StudioProject } from './project';

/** Selection shared by local files, worksheets, OpenData and the replace_data tool. */
export interface ReplacementInput {
  imported: ImportedData;
  mapping: Record<string, string>;
  keepExtra?: string[];
  renameMapped?: string[];
}

/** Sentences for the replacement preview and scoped consequences for explicit confirmation. */
export interface ReplacementReview {
  lines: string[];
  codes: string[];
  notices: string[];
}

function reviewPreparation(
  after: StudioProject,
  privateNames: Set<string>,
  review: ReplacementReview,
  agent: boolean,
) {
  const problem = preparationProblem(after);
  if (!problem) return false;
  if (agent) review.lines.push(problem);
  const broken = brokenSteps(after.source, after.recipe);
  for (const { step, missing, taken } of broken) {
    for (const [reason, columns] of [
      ['missing', missing],
      ['taken', taken],
    ] as const) {
      for (const [index, column] of columns.entries()) {
        const hidden = privateNames.has(column);
        const label = hidden ? 'a withheld column' : column;
        review.codes.push(
          `recipe:${codePart(step.id)}:${reason}:${hidden ? `@withheld-${index}` : codePart(column)}`,
        );
        review.notices.push(
          `${KIND_NAMES[step.kind]}${agent ? ` (${step.id})` : ''} ${reason === 'missing' ? 'needs' : 'cannot overwrite'} ${label}.`,
        );
      }
    }
  }
  if (broken.some(({ step }) => step.owner === 'columns'))
    review.notices.push('Choose the missing values again in Chart type.');
  review.lines.push(
    ...review.notices,
    agent
      ? 'Drawing and playback paused until preparation succeeds.'
      : 'The chart will keep showing the previous data until you fix the recipe.',
  );
  return true;
}

function readerLines(project: StudioProject, privateNames: Set<string>, withheld: boolean) {
  // Project just the base when resolving a predicate would reveal private data.
  const { shipped, embed, offer } = inspectPublication(
    withheld ? { ...project, sequence: undefined } : project,
  );
  const list = (fields: string[]) =>
    fields.filter((field) => !privateNames.has(field)).join(', ') || 'none';
  const blocked = embed instanceof Error;
  const lines = [`Publish CSV: ${list(shipped.columns)}.`];
  if (withheld) lines.push('Embed: review the sequence in Publish.');
  else if (blocked) lines.push('Embed unavailable. Review Publish before exporting.');
  else {
    lines.push(`Embed: ${list(embed.table.columns)}.`);
    if (embed.points) lines.push(`Embed points: ${list(embed.points.columns)}.`);
  }
  const status =
    offer === 'off' ? 'off' : offer === 'unavailable' ? 'no current columns' : list(offer.columns);
  lines.push(
    `Get the data${typeof offer === 'object' && (blocked || withheld) ? ' (configured only)' : ''}: ${status}.`,
  );
  return lines;
}

function mapLines(project: StudioProject, privateNames: Set<string>) {
  if (!mapOf(project.spec)) return [];
  const match = regionKeyMatch(project);
  const geo = attachedGeographyOf(project);
  if (match && !geo) return ['Map checks pending. Load the boundaries to review matches.'];
  const { coverage, issues } = mapDataOf(project, geo);
  const lines = coverage ? [coverageSentence(coverage)] : [];
  if (match?.columns.some((field) => privateNames.has(field)))
    lines.push('Place names are withheld. Review Match in Refine.');
  else
    for (const issue of issues)
      lines.push(
        issue.columns.some((column) => privateNames.has(column))
          ? 'Review the withheld map column in Publish.'
          : issue.message,
      );
  return lines;
}

/** Compare a successfully applied candidate with the snapshot the operation ran on. */
export function reviewReplacement(
  before: StudioProject,
  after: StudioProject,
  input: ReplacementInput,
  audience: 'editor' | 'agent',
): ReplacementReview {
  const agent = audience === 'agent';
  const privateNames = agent
    ? new Set([...withheldColumns(before).points, ...withheldColumns(after).points])
    : new Set<string>();
  const review = reviewFields(before, input, agent, privateNames);
  const { codes, notices, lines } = review;
  const highlight = !agent && lostHighlights(chartOf(before.spec), chartOf(after.spec), true);
  if (highlight) notices.push(highlight);
  const credit = !after.dataOrigin && retainedCredit(before);
  if (credit) notices.push(credit);
  const reminder = pointNoteReminder(before, after);
  if (reminder) notices.push(reminder);
  const totals = totalSelectionNotice(before, after);
  if (totals) notices.push(totals);
  if (reviewPreparation(after, privateNames, review, agent)) return review;
  const waiting = !!mapOf(after.spec) && !attachedGeographyOf(after) && !!after.geography;
  const drawing = waiting ? undefined : renderReport(after, reportSizes(after));
  const draw = waiting
    ? 'Base drawing pending map boundaries.'
    : drawing?.failure
      ? 'Base chart cannot draw.'
      : 'Base chart draws.';
  const status = [
    agent
      ? `Preparation current. ${draw}`
      : waiting
        ? 'Load the map boundaries to check the chart.'
        : drawing?.failure
          ? 'The chart cannot show these rows. Check the column matches.'
          : 'The chart can show these rows.',
  ];
  if (!agent && drawing && !drawing.failure) {
    const unplaced = offChartNotes(after, drawing);
    for (const note of chartOf(after.spec)?.annotations ?? []) {
      const text = note.type === 'text' ? note.text : note.label;
      const name = noteName(text);
      status.push(
        note.id && unplaced.has(note.id)
          ? `The ${name} will be off the chart.`
          : `Keeps the ${name}.`,
      );
    }
  }
  const withheld = !!after.sequence && sequenceWithheld(after);
  if (withheld) {
    notices.push(
      agent
        ? 'Playback withheld. Check hidden or identity columns in Steps.'
        : 'Check the hidden columns in Steps before playing the chart.',
    );
    codes.push('playback:@withheld');
  } else if (after.sequence) {
    const playback = inspectPlayback(after, drawing);
    if (playback) {
      const affected = new Set([...playback.confirmed, ...playback.unverified]);
      if (agent) {
        status.push(...playback.lines, ...new Set(playback.failures.map(sequenceProblem)));
      } else if (playback.lines.length) {
        const names = after.sequence.steps.flatMap((step, index) =>
          affected.has(step.id) ? [step.name ? `“${step.name}”` : `step ${index + 1}`] : [],
        );
        const review = names.length
          ? `Review ${new Intl.ListFormat('en').format(names)} in Steps.`
          : 'Check the chart in Steps.';
        status.push(playback.failures.length ? `Playback will stop. ${review}` : review);
      }
      if (playback.failures.length) {
        for (const id of affected) codes.push(`playback:${codePart(id)}`);
        if (!playback.confirmed.length) codes.push('playback:@base');
      } else if (!playback.lines.length) status.push('Playback ready at chart and phone widths.');
    }
  }
  const map = mapLines(after, privateNames);
  return {
    codes: [...new Set(codes)],
    notices,
    lines: [...lines, ...notices, ...status, ...map, ...readerLines(after, privateNames, withheld)],
  };
}
