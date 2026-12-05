/** The notice a replace gives about missing columns and taken derived output names. */

import type { StudioProjectV2 } from './project-format/types';
import { type BrokenStep, brokenSteps } from './recipe/broken';

type StudioProject = StudioProjectV2;

/** "Note", "Note and Source", "Note, Source and Rate". */
export function namesText(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Every column the `steps` miss, each once, in step order. */
function missedColumns(steps: readonly BrokenStep[]): string[] {
  return [...new Set(steps.flatMap(({ missing }) => missing))];
}

/** "The new data has no Region column. 1 recipe step is broken: remap or remove it." */
function brokenStepsSentence(steps: readonly BrokenStep[]): string | null {
  const columns = missedColumns(steps);
  const taken = [...new Set(steps.flatMap((step) => step.taken))];
  if (!columns.length && !taken.length) return null;
  const problems = [
    ...(columns.length
      ? [
          `The new data has no ${namesText(columns)} ${columns.length === 1 ? 'column' : 'columns'}.`,
        ]
      : []),
    ...(taken.length
      ? [
          `${namesText(taken)} ${taken.length === 1 ? 'is now a source column' : 'are now source columns'}.`,
        ]
      : []),
  ];
  const lacking = problems.join(' ');
  return steps.length === 1
    ? `${lacking} 1 recipe step is broken: remap or remove it.`
    : `${lacking} ${steps.length} recipe steps are broken: remap or remove them.`;
}

/** RFC 05's "1 column in Columns is missing: Rate. Choose its values again in Chart type." */
function columnsStepSentence(steps: readonly BrokenStep[]): string | null {
  const columns = missedColumns(steps);
  const takenSteps = steps.filter(({ taken }) => taken.length);
  const taken = brokenStepsSentence(takenSteps.map((step) => ({ ...step, missing: [] })));
  if (!columns.length) return taken;
  const missing =
    columns.length === 1
      ? `1 column in Columns is missing: ${columns[0]}. Choose its values again in Chart type.`
      : `${columns.length} columns in Columns are missing: ${columns.join(', ')}. Choose their values again in Chart type.`;
  return taken ? `${missing} ${taken}` : missing;
}

/** "Note was not in the new data and was removed." */
function removedSentence(columns: readonly string[]): string | null {
  if (!columns.length) return null;
  const verb = columns.length === 1 ? 'was' : 'were';
  return `${namesText(columns)} ${verb} not in the new data and ${verb} removed.`;
}

/**
 * Describes missing source columns and taken derived outputs: broken Data steps, broken Columns
 * steps, then removed columns nothing read. Undefined when no notice is needed.
 */
export function replaceNotice(next: StudioProject, missing: readonly string[]): string | undefined {
  const broken = brokenSteps(next.source, next.recipe);
  const dataSteps = broken.filter(({ step }) => step.owner !== 'columns');
  const columnsSteps = broken.filter(({ step }) => step.owner === 'columns');
  const read = new Set(missedColumns(broken));
  const sentences = [
    brokenStepsSentence(dataSteps),
    columnsStepSentence(columnsSteps),
    removedSentence(missing.filter((column) => !read.has(column))),
  ].filter((sentence) => sentence !== null);
  return sentences.length ? sentences.join(' ') : undefined;
}
