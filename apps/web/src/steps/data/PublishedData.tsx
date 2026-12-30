/** Shows what the published CSV includes before the author downloads it. */

import { inspectPublication, type ReaderTable } from '@openstudio/core/publication';
import { columnPhrase, foldedSentence, publishedSentence } from '@openstudio/core/shipped-data';
import { type JSX, type RefObject, useMemo, useState } from 'react';
import type { ExportFailure } from '../../editor/commands/downloads';
import { splitNoticeMessage } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Notice } from '../../ui';

function rowDescription(table: ReaderTable) {
  return `${table.columns.length ? columnPhrase(table.columns) : 'no columns'}, ${table.rows} ${table.rows === 1 ? 'row' : 'rows'}`;
}

/** States which columns and rows leave with the chart. */
export function PublishedData({
  dataRef,
}: {
  dataRef: RefObject<HTMLFieldSetElement | null>;
}): JSX.Element {
  const { state, downloadData, stalePreparation } = useEditor();
  const project = state.history.present;
  const publication = useMemo(
    () => (stalePreparation ? undefined : inspectPublication(project)),
    [project, stalePreparation],
  );
  const disabled = state.exporting || !publication;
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
      className="grid min-w-0 gap-2 focus-visible:focus-ring-inset"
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
              })}.${foldedSentence(publication.shipped, publication.shipped.columns)}`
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
