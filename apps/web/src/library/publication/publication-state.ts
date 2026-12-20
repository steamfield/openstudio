/**
 * Plain rules for a chart's publication in the accounts library: its status label, which charts
 * in a deletion are still live, and who may take a live chart down.
 */
import type { PublicationSummary } from '@openstudio/library/publishing';

/** What the Status column says about a chart's public copy. */
export type PublicationLabel = 'Draft' | 'Published' | 'Unpublished changes';

/** Whether the server found the saved chart different from its public version. */
export type ChangeCheck = 'checking' | 'same' | 'changed' | 'failed';

/** The member deciding whether they can unpublish. */
export interface Viewer {
  id: string;
  role: 'admin' | 'member';
}

/** A chart in a deletion that is still live, with the title the library shows for it. */
export interface LiveChart {
  id: string;
  title: string;
  summary: PublicationSummary;
}

/** Indexes the server's summaries by chart id, keeping only charts that are live now. */
export function liveById(summaries: readonly PublicationSummary[]) {
  return new Map(summaries.filter((s) => s.published).map((s) => [s.chartId, s]));
}

/** The Status label for a chart, given its live summary (if any) and the last change check. */
export function publicationLabel(
  summary: PublicationSummary | undefined,
  check: ChangeCheck,
): PublicationLabel {
  if (!summary) return 'Draft';
  return check === 'changed' ? 'Unpublished changes' : 'Published';
}

/** The cache key for one change check: a new save or a new publication asks again. */
export function changeKey(id: string, revision: number, version: number): string {
  return `${id}:${revision}:${version}`;
}

/** The charts in `charts` that the server lists as live, in the order they were chosen. */
export function liveAmong(
  charts: readonly { id: string; title: string }[],
  live: ReadonlyMap<string, PublicationSummary>,
): LiveChart[] {
  return charts.flatMap(({ id, title }) => {
    const summary = live.get(id);
    return summary ? [{ id, title, summary }] : [];
  });
}

/** The publisher and admins may take a chart down; the server applies the same rule. */
export function canTakeDown(summary: PublicationSummary, viewer: Viewer): boolean {
  return viewer.role === 'admin' || summary.publishedBy === viewer.id;
}

/** The sentence opening the unpublish-first dialog, naming how much of the choice is live. */
export function unpublishFirstSentence(liveCount: number, total: number): string {
  if (total === 1) return 'This chart is published. Unpublish it before you delete it.';
  const verb = liveCount === 1 ? 'is' : 'are';
  return `${liveCount} of the ${total} charts you chose ${verb} published. Unpublish them before you delete any of them.`;
}

/** Who to ask when the viewer cannot take a chart down themselves. */
export function askToUnpublish(summary: PublicationSummary): string {
  return summary.publisher
    ? `${summary.publisher} or an admin can unpublish it.`
    : 'An admin can unpublish it.';
}
