/** One public-data search result as a row of the results list. */

import { MAX_IMPORT_ROWS } from '@openstudio/core/import/limits';
import { ListBoxItem } from 'react-aria-components';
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
      className="group border-b border-line px-4 py-3 outline-none data-selected:bg-panel focus-visible:focus-ring-inset"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="type-body-strong text-ink">{dataset.name}</span>
        <span className="flex items-center gap-2 type-caption text-muted">
          {dataset.periodYears ? (
            <>
              {dataset.period}
              <CoverageBar years={dataset.periodYears} from={1980} to={new Date().getFullYear()} />
            </>
          ) : (
            'No period'
          )}
          <span
            role="img"
            aria-label="Selected dataset"
            className="invisible group-data-selected:visible"
          >
            <Icon name="caret-right" />
          </span>
        </span>
      </div>
      <p className="type-caption text-muted">{facts.join(' · ')}</p>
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
