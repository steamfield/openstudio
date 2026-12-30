import type { Publication } from '@openstudio/core/publication';
import { columnPhrase, foldedSentence } from '@openstudio/core/shipped-data';
import { useId } from 'react';
import { useEditor } from '../../editor/EditorProvider';
import { Checkbox, Switch } from '../../ui';

/** Controls the columns readers can download from the embed. */
export function GetTheData({ publication }: { publication: Publication }) {
  const { apply } = useEditor();
  const {
    shipped: { columns: shipped, offerableColumns: columns },
    offer,
    embed,
  } = publication;
  const checked = typeof offer === 'string' ? [] : offer.columns;
  const folded =
    embed instanceof Error ? '' : foldedSentence(publication.shipped, embed.table.columns);
  const on = offer !== 'off';
  const emptyId = useId();
  const lastId = useId();

  return (
    <div className="grid gap-2">
      <Switch
        label="Get the data"
        value={on}
        isDisabled={!on && shipped.length === 0}
        aria-describedby={
          offer === 'unavailable' || (!on && shipped.length === 0) ? emptyId : undefined
        }
        onChange={(value) =>
          value
            ? apply({ name: 'published.setGetTheData', input: { columns: shipped } })
            : apply({ name: 'published.turnOffGetTheData', input: {} })
        }
      />
      {!on && shipped.length === 0 && (
        <p id={emptyId} className="type-caption text-muted">
          Choose fields for the chart in Visualize, or import a project that publishes columns.
        </p>
      )}
      {offer === 'unavailable' && (
        <p id={emptyId} className="type-caption text-muted">
          No selected columns are available. Choose a column or turn off Get the data.
        </p>
      )}
      {folded && (
        <p className="type-caption wrap-anywhere text-muted">In the embed, {folded.trim()}</p>
      )}
      {on && (
        <>
          <fieldset
            aria-label="Columns readers can download"
            aria-describedby={checked.length === 1 ? lastId : undefined}
            className="flex min-w-0 flex-col gap-1 pl-7"
          >
            {columns.map((column) => (
              <Checkbox
                key={column}
                label={column}
                value={checked.includes(column)}
                isDisabled={checked.length === 1 && checked[0] === column}
                onChange={(value) =>
                  apply({
                    name: 'published.setGetTheData',
                    input: {
                      columns: columns.filter((name) =>
                        name === column ? value : checked.includes(name),
                      ),
                    },
                  })
                }
              />
            ))}
            {checked.length === 1 && (
              <p id={lastId} className="type-caption text-muted">
                Choose at least one column, or turn off Get the data.
              </p>
            )}
          </fieldset>
          {typeof offer !== 'string' && (
            <p className="type-caption wrap-anywhere text-muted">
              {embed instanceof Error
                ? 'Once the embed is available, Get the data will offer'
                : 'Get the data offers'}{' '}
              the {columnPhrase(offer.columns)}, {offer.rows} {offer.rows === 1 ? 'row' : 'rows'}.
              {foldedSentence(publication.shipped, offer.columns)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
