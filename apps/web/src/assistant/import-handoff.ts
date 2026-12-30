/** Keeps the author's instructions separate from search questions and provider history. */
import { periodClaims } from '@openstudio/core/assistant/period-claims';
import type { TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { noteTexts } from '@openstudio/core/changed-parts';
import { isAttachedCopy } from '@openstudio/core/geography/reference';
import { acceptedSource } from '@openstudio/core/opendata/accepted-source';
import { calendar } from '@openstudio/core/opendata/source-coverage';
import { sourceFacts, verifiedYears } from '@openstudio/core/opendata/source-facts';
import type { StudioProject } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import {
  type AssistantContinuation,
  CONTINUATION_CHARACTERS,
  CONTINUATION_MESSAGES,
} from '@openstudio/library/assistant-record';
import type { FindDataRequest } from '../opendata/request';

/** Only the opening search's question is itself an author message. */
export function reviewBrief(
  request: Pick<FindDataRequest, 'brief' | 'revision' | 'question'>,
  followUp?: string,
) {
  const sent = request.brief ?? (request.revision ? [] : [request.question]);
  return followUp ? [...sent, followUp] : sent;
}

/** Returns no draft when the author must first choose what to retain. */
export function boundedBrief(brief: string[]) {
  if (
    !brief.length ||
    brief.length > CONTINUATION_MESSAGES ||
    brief.join('').length > CONTINUATION_CHARACTERS ||
    brief.some((text) => !text.trim())
  )
    return;
  return brief;
}

/** Offers nearby wording for confirmation without copying a whole answer into the request. */
export function previousInstruction(entries: TranscriptEntry[]): string[] {
  const previous = entries.at(-4);
  const answer = entries.at(-3);
  const current = entries.at(-2);
  if (previous?.role !== 'you' || answer?.role !== 'assistant' || current?.role !== 'you')
    return [];
  const quote =
    /(?:title|headline|heading)\b[^“"‘'\n]{0,40}(?:[“"]([^”"\n]+)[”"]|[‘']([^’'\n]+)[’'])/iu.exec(
      answer.text,
    );
  const title = quote?.[1] ?? quote?.[2];
  if (!title && !/^(yes|please|sure|do that|go ahead)\b/i.test(current.text)) return [];
  return [previous.text, ...(title ? [`Title: ${title}`] : [])];
}

/** An accepted request in this tab, including an unsent request available to Redo. */
export interface Receipt {
  request: AssistantContinuation;
  project: StudioProject;
  status: 'accepted' | 'changed' | 'restored' | 'withdrawn';
  sent: boolean;
}

/** Records the exact source the author approved, shared by direct and batch imports. */
export function acceptedReceipt(project: StudioProject, brief: string[], columns: number) {
  const source = acceptedSource(project);
  const receipt: Receipt | undefined = source && {
    request: { brief, source: source.fingerprint, rows: project.source.length, columns },
    project,
    status: 'accepted',
    sent: false,
  };
  return { source, receipt };
}

/** Only a completed edit resolves the request. A partial reply may already have made changes. */
export function completedEdit(answer: TranscriptEntry | undefined, brief: readonly string[]) {
  if (answer?.role !== 'assistant' || answer.status !== 'done' || !answer.changes.length)
    return false;
  // A finished turn can still have skipped a requested part of the chart.
  const words = brief.join(' ');
  if (
    /\b(?:add|write|include|place)\s+(?:(?:a|an|the)\s+)?(?:note|annotation)\b/i.test(words) &&
    !answer.changes.some(
      (change) => change.operation === 'annotation.add' || change.ref === 'chrome:footer',
    )
  )
    return false;
  if (
    /\b(?:shorten|change|set|write|add)\s+(?:(?:a|the)\s+)?(?:title|headline)\b/i.test(words) &&
    !answer.changes.some((change) => change.ref === 'chrome:title')
  )
    return false;
  return true;
}

/** Restores only instructions saved against this exact source. */
export function restoreReceipt(
  project: StudioProject,
  request?: AssistantContinuation,
): Receipt | undefined {
  if (
    !request ||
    acceptedSource(project)?.fingerprint !== request.source ||
    project.source.length !== request.rows
  )
    return;
  return { request, project, status: 'restored', sent: false };
}

/** An attachment is invisible, a chart edit needs review and a source change withdraws the draft. */
export function afterChartChange(receipt: Receipt, project: StudioProject): Receipt | undefined {
  if (receipt.project === project || isAttachedCopy(receipt.project, project)) return receipt;
  const same =
    receipt.status !== 'withdrawn' &&
    receipt.project.source === project.source &&
    receipt.project.dataOrigin === project.dataOrigin;
  if (!same && acceptedSource(project)?.fingerprint !== receipt.request.source)
    return receipt.status === 'withdrawn' ? receipt : { ...receipt, project, status: 'withdrawn' };
  if (receipt.status === 'withdrawn' && receipt.sent) return;
  return { ...receipt, project, status: receipt.status === 'withdrawn' ? 'accepted' : 'changed' };
}

const monthName = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function period(project: StudioProject, accepted: boolean) {
  const facts = sourceFacts(project, { accepted });
  if (!facts || facts.conflict) return;
  const fact = facts.observed.kind === 'verified' ? facts.observed : facts.filter;
  if (fact.kind !== 'verified') return;
  const years = verifiedYears(fact);
  const first = years[0],
    last = years.at(-1);
  if (!first || !last) return;
  const dates =
    fact === facts.observed
      ? project.spec.data
          .map((row) => calendar(row[fact.field]))
          .filter((day): day is string => !!day && day.length > 4)
          .sort()
      : [];
  const start = dates[0],
    end = dates.at(-1);
  const label =
    start && end
      ? [start, end].map((date) => monthName.format(new Date(date))).join(' through ')
      : first === last
        ? first
        : `${first} to ${last}`;
  return { first, last, label };
}

/** The period and stale manual labels visible before the approved calls run. */
export interface PeriodReview {
  before?: string;
  after?: string;
  warnings: string[];
}

function labels({ spec }: StudioProject) {
  const { chrome } = spec;
  return [
    ['Title', chrome?.title],
    ['Subtitle', chrome?.subtitle],
    ['Note', chrome?.footer],
    ['Description', chartOf(spec)?.description],
    ['Alt text', spec.a11y?.description],
    ...Array.from(noteTexts(spec).values(), (text) => ['Note', text] as const),
  ] as const;
}

/** Checks surviving copy against the same verified calendar references used for drafted figures.
 * @throws {ProjectFormatError} When annotations are malformed.
 */
export function reviewPeriods(
  before: StudioProject,
  after: StudioProject,
  accepted: boolean,
): PeriodReview | undefined {
  const old = period(before, accepted);
  const next = period(after, false);
  if (!old && !next) return;
  const review: PeriodReview = { before: old?.label, after: next?.label, warnings: [] };
  if (!old || !next || old.label === next.label) return review;
  const { first, last } = old;
  const source = { project: before, computed: [], sourceAccepted: accepted };
  for (const [name, value] of labels(after)) {
    const text = typeof value === 'string' ? value : value?.text;
    if (!text) continue;
    const range = first === last ? first : `${first} to ${last}`;
    const claim =
      first === last ? text : text.replace(/\b(\d{4})\s+(?:to|through)\s+(\d{4})\b/g, '$1–$2');
    if (first !== last && !claim.includes(`${first}–${last}`)) continue;
    const removed = periodClaims(claim, source).text;
    if (!claim.includes(first) || removed.includes(first) || removed.includes(last)) continue;
    review.warnings.push(`${name} still says ${range}. New rows cover ${next.label}.`);
  }
  return review;
}
