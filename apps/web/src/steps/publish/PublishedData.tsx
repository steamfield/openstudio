/** Presents the project's published-data policy under Checks. */

import type { Publication, ReaderTable } from '@openstudio/core/embed-document';
import { columnPhrase, publishedSentence } from '@openstudio/core/shipped-data';
import { type JSX, type RefObject, useState } from 'react';
import type { ExportFailure } from '../../editor/commands/downloads';
import { splitNoticeMessage } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Notice } from '../../ui';

function rowDescription(table: ReaderTable) {
  return `${table.columns.length ? columnPhrase(table.columns) : 'no columns'}, ${table.rows} ${table.rows === 1 ? 'row' : 'rows'}`;
}

/** States which columns and rows leave with the chart. */
export function PublishedData({
  publication,
  dataRef,
}: {
  publication?: Publication;
  dataRef: RefObject<HTMLFieldSetElement | null>;
}): JSX.Element {
  const { state, downloadData } = useEditor();
  const disabled = state.exporting || !publication;
  const project = state.history.present;
  const embed = publication?.embed;
  const separate = embed instanceof Error || embed?.points;
  const sentence = publication && publishedSentence(publication.shipped);
  const [feedback, setFeedback] = useState<{ project: typeof project; failure?: ExportFailure }>();
  const failure = feedback?.project === project ? feedback.failure : undefined;
  const message = failure ? splitNoticeMessage(failure.message) : undefined;
  const run = () => setFeedback({ project, failure: downloadData() });
  return (
    <fieldset
      ref={dataRef}
      tabIndex={-1}
      aria-label="Published data"
      className="grid gap-2 p-3 focus-visible:focus-ring-inset"
    >
      {sentence && (
        <p className="type-body wrap-anywhere text-ink-2">
          <strong className="type-body-strong text-ink">
            {separate ? 'Publish CSV:' : sentence.lead}
          </strong>{' '}
          {separate && publication
            ? `${rowDescription({
                columns: publication.shipped.columns,
                rows: publication.shipped.rows.length,
              })}.`
            : sentence.text}
        </p>
      )}
      {embed instanceof Error ? (
        <p className="type-caption text-muted">Embed unavailable. Review the warning in Embed.</p>
      ) : (
        embed?.points && (
          <p className="type-body wrap-anywhere text-ink-2">
            {embed.table.rows > 0 && `Embed data includes ${rowDescription(embed.table)}. `}
            Embed points: {rowDescription(embed.points)}.
          </p>
        )
      )}
      <div className="flex">
        <Button variant="text" isDisabled={disabled} onPress={run}>
          Download data
        </Button>
      </div>
      {failure && message && (
        <Notice
          tone={failure.tone}
          title={message.message}
          actions={
            <Button variant="secondary" isDisabled={disabled} onPress={run}>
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
