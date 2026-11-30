/** Presents the project's published-data policy under Checks. */

import { publishedSentence, shippedData } from '@openstudio/core/shipped-data';
import { type JSX, useMemo } from 'react';
import { useEditor } from '../../editor/EditorProvider';

/** Props for the published-data sentence, which reads the project from the editor. */
export type PublishedDataProps = Record<never, never>;

/** States which columns and rows leave with the chart. */
export function PublishedData(_props: PublishedDataProps = {}): JSX.Element {
  const { state } = useEditor();
  const project = state.history.present;
  const { lead, text } = useMemo(() => publishedSentence(shippedData(project)), [project]);
  return (
    <p className="type-body wrap-anywhere p-3 text-ink-2">
      <strong className="type-body-strong text-ink">{lead}</strong> {text}
    </p>
  );
}
