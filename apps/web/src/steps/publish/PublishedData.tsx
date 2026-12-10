/** Presents the project's published-data policy under Checks. */

import { publishedSentence, shippedData } from '@openstudio/core/shipped-data';
import { type JSX, useMemo, useState } from 'react';
import type { ExportFailure } from '../../editor/commands/downloads';
import { splitNoticeMessage } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Notice } from '../../ui';

/** Props for the published-data sentence, which reads the project from the editor. */
export type PublishedDataProps = Record<never, never>;

/** States which columns and rows leave with the chart. */
export function PublishedData(_props: PublishedDataProps = {}): JSX.Element {
  const { state, downloadData } = useEditor();
  const project = state.history.present;
  const { lead, text } = useMemo(() => publishedSentence(shippedData(project)), [project]);
  const [feedback, setFeedback] = useState<{ project: typeof project; failure?: ExportFailure }>();
  const failure = feedback?.project === project ? feedback.failure : undefined;
  const message = failure ? splitNoticeMessage(failure.message) : undefined;
  const run = () => setFeedback({ project, failure: downloadData() });
  return (
    <fieldset aria-label="Published data" className="grid gap-2 p-3">
      <p className="type-body wrap-anywhere text-ink-2">
        <strong className="type-body-strong text-ink">{lead}</strong> {text}
      </p>
      <div className="flex">
        <Button variant="text" isDisabled={state.exporting} onPress={run}>
          Download data
        </Button>
      </div>
      {failure && message && (
        <Notice
          tone={failure.tone}
          title={message.message}
          actions={
            <Button variant="secondary" isDisabled={state.exporting} onPress={run}>
              Try again
            </Button>
          }
        >
          {message.body}
        </Notice>
      )}
    </fieldset>
  );
}
