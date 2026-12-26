/**
 * Decides whether an agent's change may touch the parts a person set, and words the answer.
 * Pure: the tools read the person's parts and both versions of the chart, and pass them in.
 */

import {
  CHART_PARTS,
  type ChartPart,
  changedParts,
  describeParts,
  isChartPart,
  type NoteTexts,
  noteTexts,
  partGroups,
} from '@openstudio/core/changed-parts';
import { andList } from '@openstudio/core/geography/wording';
import { OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import type { PersonParts } from '../file-store/person-parts';
import { agentInput } from './results';

/** How a change meets the parts a person set. */
export interface PartApproval {
  /** A person's parts the change alters without leave. Any of them stops the save. */
  refused: ChartPart[];
  /** A person's parts the change alters with leave. */
  accepted: ChartPart[];
  /** Names sent in `accept` that the change leaves alone. Any of them stops the save. */
  untouched: ChartPart[];
  /** The complete `accept` list that lets the same change through. */
  retry: ChartPart[];
  /** "A person set the title and the legend." over the refused parts. Empty when there are none. */
  personSet: string;
}

/**
 * Checks the part names an agent sent in `accept`. An empty list means the same as none.
 * @throws {OperationInputError} When a name is repeated or isn't a part of a chart.
 */
export function readAcceptedParts(names: readonly string[]): ChartPart[] {
  const parts: ChartPart[] = [];
  for (const name of names) {
    if (!isChartPart(name))
      throw new OperationInputError(
        `“${agentInput(name)}” is not a part of a chart. Use ${CHART_PARTS.join(', ')} or note:<id> in accept.`,
      );
    if (parts.includes(name))
      throw new OperationInputError(`accept lists ${agentInput(name)} twice. List each part once.`);
    parts.push(name);
  }
  return parts;
}

/**
 * The ids of the notes on a chart, as `partGroups` takes them to tell which notes a type change
 * dropped. Their texts are left empty, because a refusal is logged and must name no value.
 */
function noteIds(project: StudioProject): NoteTexts {
  return new Map([...noteTexts(project.spec).keys()].map((id) => [id, '']));
}

/** "A person set the title and the legend.", with each group of parts named once. */
function personSetSentence(parts: readonly ChartPart[], notes: NoteTexts): string {
  if (!parts.length) return '';
  const names = partGroups(parts, notes).map(
    ({ part, includes }) => `the ${describeParts([part, ...includes], notes)}`,
  );
  return `A person set ${andList(names)}.`;
}

/**
 * Compares a change with what a person set and what the agent was told to accept. Accepting a part
 * also accepts the changed parts it stands for.
 */
export function approveParts(
  { before, after }: { before: StudioProject; after: StudioProject },
  person: PersonParts,
  accept: readonly ChartPart[] = [],
): PartApproval {
  const changed = changedParts(before, after);
  const notes = noteIds(after);
  const included = partGroups(changed, notes)
    .filter(({ part }) => accept.includes(part))
    .flatMap(({ includes }) => includes);
  const allowed = new Set([...accept, ...included]);
  const held = new Set(person.status === 'known' ? person.parts.map(({ part }) => part) : []);
  const personal = changed.filter((part) => held.has(part));
  const refused = personal.filter((part) => !allowed.has(part));
  return {
    refused,
    accepted: personal.filter((part) => allowed.has(part)),
    untouched: accept.filter((part) => !changed.includes(part)),
    retry: [...accept.filter((part) => changed.includes(part)), ...refused],
    personSet: personSetSentence(refused, notes),
  };
}

/** Whether nothing about a person's parts stops the save. */
export function isApproved({ refused, untouched }: PartApproval): boolean {
  return !refused.length && !untouched.length;
}

/** The correction for accepted names the change leaves alone, or an empty string for none. */
export function untouchedSentence(parts: readonly ChartPart[]): string {
  return parts.length
    ? `accept lists ${andList(parts.map(agentInput))}, which this change doesn't touch.`
    : '';
}

/** The refusal of a change, with the one `accept` list that would let it through. */
export function partRefusal({ personSet, untouched, retry }: PartApproval): string {
  const sendAgain = retry.length
    ? `send the same call with accept: ${JSON.stringify(retry)}.`
    : 'send the same call without accept.';
  return [
    untouchedSentence(untouched),
    personSet,
    'Nothing was saved.',
    `${personSet ? 'If they asked for this' : 'To make the change'}, ${sendAgain}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** What a preview says about parts a save would refuse, or an empty string for none. */
export function partPreview({ personSet, refused }: PartApproval): string {
  return personSet
    ? `${personSet} Saving this is refused unless they asked for it and the call has accept: ${JSON.stringify(refused)}.`
    : '';
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const TIME = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone: 'UTC' });

/**
 * The line `read_chart` adds about a person's work, or an empty string when there is none.
 * Parts go by the names `accept` takes. A time is given once for parts set in the same minute.
 */
export function personPartsLine(person: PersonParts): string {
  if (person.status === 'unreadable')
    return "OpenStudio can't tell what a person changed on this chart.";
  if (person.status === 'none' || !person.parts.length) return '';
  let lastTime = '';
  const parts = person.parts.map(({ part, at }) => {
    const time = `${DAY.format(at)}, ${TIME.format(at)} UTC`;
    if (time === lastTime) return part;
    lastTime = time;
    return `${part} (${time})`;
  });
  return `A person set: ${parts.join(', ')}. Ask before changing these.`;
}
