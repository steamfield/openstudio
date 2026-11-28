import type { JSX } from 'react';
import { Button } from '../../ui';
import { useEditor } from '../EditorProvider';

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
  const { navigate } = useEditor();
  return (
    <div className="flex min-h-75 flex-col items-start justify-center gap-3 p-8">
      <h2 className="type-headline-small m-0 tracking-headline text-ink">No data yet</h2>
      <p className="type-body-large m-0 max-w-[44ch] text-ink-2">
        A chart needs a table. Paste one, drop a file or open a sample in the Data step, and it is
        drawn here.
      </p>
      <Button variant="primary" onPress={() => navigate({ name: 'data' })}>
        Go to Data
      </Button>
    </div>
  );
}
