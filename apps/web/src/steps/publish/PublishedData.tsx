/** Presents the project's published-data policy under Checks. */

import { publishedSentence, shippedData } from '@openstudio/core/shipped-data';
import { type JSX, useMemo } from 'react';
import { downloadData } from '../../editor/commands/downloads';
import { useEditor } from '../../editor/EditorProvider';
import { Button } from '../../ui';

/** Props for the published-data sentence, which reads the project from the editor. */
export type PublishedDataProps = Record<never, never>;

/** States which columns and rows leave with the chart. */
export function PublishedData(_props: PublishedDataProps = {}): JSX.Element {
  const { state, dispatch } = useEditor();
  const project = state.history.present;
  const { lead, text } = useMemo(() => publishedSentence(shippedData(project)), [project]);
  return (
    <div className="grid gap-2 p-3">
      <p className="type-body wrap-anywhere text-ink-2">
        <strong className="type-body-strong text-ink">{lead}</strong> {text}
      </p>
      <div className="flex">
        <Button
          variant="ghost"
          isDisabled={state.exporting}
          onPress={() => {
            downloadData(project);
            dispatch({ type: 'exportEnded', message: 'Your CSV export is ready.' });
          }}
        >
          Download data
        </Button>
      </div>
    </div>
  );
}
