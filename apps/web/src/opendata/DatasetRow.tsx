/** One public-data search result as a row of the results list. */

import { MAX_IMPORT_ROWS } from '@openstudio/core/import/limits';
import { ListBoxItem, Text } from 'react-aria-components';
import { Icon } from '../ui/Icon';
import { CoverageBar } from './CoverageBar';
import type { DatasetSummary } from './client';
import { TOO_LARGE_COPY } from './copy';

/** Props for {@link DatasetRow}. */
export interface DatasetRowProps {
  dataset: DatasetSummary;
}

/** Renders a selectable dataset summary. */
export function DatasetRow({ dataset }: DatasetRowProps) {
  const facts = [
    dataset.agency ?? dataset.provider.toUpperCase(),
    dataset.rows === undefined
      ? undefined
      : `${dataset.rows.toLocaleString('en-US')} rows${dataset.rows > MAX_IMPORT_ROWS ? `, ${TOO_LARGE_COPY}` : ''}`,
    dataset.temporalGranularity,
    dataset.geographicScope,
  ].filter(Boolean);
  return (
    <ListBoxItem
      id={dataset.ref}
      textValue={dataset.name}
      className="group min-w-0 wrap-anywhere border-b border-line px-4 py-3 outline-none data-selected:bg-panel focus-visible:focus-ring-inset"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Text slot="label" className="type-body-strong text-ink">
          {dataset.name}
        </Text>
        <span className="flex min-w-0 flex-wrap items-center gap-2 type-caption text-muted">
          {dataset.periodYears ? (
            <>
              <span className="whitespace-nowrap">{dataset.period}</span>
              <span aria-hidden="true">
                <CoverageBar
                  years={dataset.periodYears}
                  from={1980}
                  to={new Date().getFullYear()}
                />
              </span>
            </>
          ) : (
            'No period'
          )}
          <span aria-hidden="true" className="invisible group-data-selected:visible">
            <Icon name="caret-right" />
          </span>
        </span>
      </div>
      <Text slot="description" className="block type-caption text-muted">
        {facts.join(' · ')}
      </Text>
      {(dataset.descriptionLayman ?? dataset.description) && (
        <p className="type-body line-clamp-2 text-ink-2">
          {dataset.descriptionLayman ?? dataset.description}
        </p>
      )}
      <div className="flex flex-wrap gap-1">
        {dataset.columns.slice(0, 4).map((column) => (
          <span className="type-code border border-line px-1 text-muted" key={column.name}>
            {column.name}
          </span>
        ))}
        {dataset.columns.length > 4 && (
          <span className="type-caption text-muted">+{dataset.columns.length - 4} more</span>
        )}
      </div>
    </ListBoxItem>
  );
}
