import type { JSX } from 'react';

/**
 * Lane g. The paper while the document has no rows, from the NoData mock.
 *
 * Contract:
 * - A `type-headline-small` heading "No data yet".
 * - The copy "A chart needs a table. Paste one, drop a file or open a sample in
 *   the Data step, and it is drawn here." in `type-body-large`.
 * - A primary Button "Go to Data" that calls `navigate({ name: 'data' })` from
 *   `useEditor()`. It is the screen's one primary; the step footer shows no
 *   Proceed while there is no data.
 *
 * No product path reaches this screen today: OpenChart rejects empty data, so
 * it is covered by the `selectHasData` and `stepFooter` unit tests only.
 */

/** The no-data paper. */
export function NoDataScreen(): JSX.Element {
  return <div data-stub="NoDataScreen" />;
}
