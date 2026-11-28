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
 * - A Button "Go to Data" that calls `navigate({ name: 'data' })` from
 *   `useEditor()`. It is the screen's one primary, as the step footer shows no
 *   Proceed while there is no data, except while `saveIsFailing` holds: then it
 *   is secondary and the notice row's "Download project" is the primary.
 *
 * No product path reaches this screen today: OpenChart rejects empty data, so
 * it is covered by the `selectHasData` and `stepFooter` unit tests only.
 */

/** The no-data paper. */
export function NoDataScreen(): JSX.Element {
  const { navigate, saveIsFailing } = useEditor();
  return (
    <div className="flex min-h-75 flex-col items-start justify-center gap-3 p-8">
      <h2 className="type-headline-small text-ink">No data yet</h2>
      <p className="type-body-large max-w-measure text-ink-2">
        A chart needs a table. Paste one, drop a file or open a sample in the Data step, and it is
        drawn here.
      </p>
      <Button
        variant={saveIsFailing ? 'secondary' : 'primary'}
        onPress={() => navigate({ name: 'data' })}
      >
        Go to Data
      </Button>
    </div>
  );
}
