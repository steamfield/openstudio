/** Status and recovery text shared by the data review and chat. */
import type { ProposedData } from '../opendata/tools';
import type { DataReview } from './data-review';

/** Reasons that block acceptance before the editor runs the import. */
export const reviewCopy = {
  includeColumn: 'Edit the request to include it.',
  includeColumns: 'Edit the request to include them.',
  viewer: 'This chart is open in another tab. Take over to edit here.',
  chart: 'The chart changed. Check this result again.',
  source: 'The source changed. Start a new data request.',
  noQuery: 'The rows were edited or replaced, so the saved query is gone. Start a new search.',
  destination: 'The model or workspace settings changed. Check this result again.',
  unavailable: 'Reconnect and check the workspace settings before using this result.',
  changed: 'The import changed. Review it again.',
  draft: 'You have unsent changes. Send them or use the reviewed request.',
  accepted: 'This result has already been used.',
  cancelled: 'The new data request was cancelled.',
  noResult: 'OpenData returned no result. Edit the data request.',
  discarded: 'The OpenData result was discarded.',
  ready: 'The OpenData result is ready for review.',
  interrupted: 'The chart or model changed. Send the request again.',
  searching: 'Searching OpenData…',
};

/** Counts only the rows and columns the service returned. */
export function resultCounts({ result }: ProposedData) {
  const rows = result.rows.length;
  const columns = result.columns.length;
  return `${rows.toLocaleString('en-US')} ${rows === 1 ? 'row' : 'rows'} · ${columns} ${columns === 1 ? 'column' : 'columns'}`;
}

/** A short account of compatibility for chat, without the query or its preview. */
export function reviewSummary(review: DataReview) {
  if (!review.reason) return reviewCopy.ready;
  if (
    review.reason.endsWith(reviewCopy.includeColumn) ||
    review.reason.endsWith(reviewCopy.includeColumns)
  )
    return review.reason.slice(0, 300);
  const remedies = review.options.map(({ route }) =>
    route === 'line' ? 'Review as line chart.' : 'Review as table.',
  );
  return [review.reason.slice(0, 300), ...remedies, 'Edit the data request.'].join(' ');
}
