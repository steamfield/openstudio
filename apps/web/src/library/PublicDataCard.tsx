/** Hands a public-data search from the new-chart page to its own route. */

import { useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { FIND_QUERY_LIMIT, formatAppRoute } from '../app/routes';
import { EXAMPLE_SEARCHES, SEARCH_SENT_TO_OPENDATA_COPY } from '../opendata/copy';
import { Button, TextField } from '../ui';

/** Props for {@link PublicDataCard}. */
export interface PublicDataCardProps {
  disabled: boolean;
  /** The project a chart started from the search is filed in. */
  projectId?: string;
  /** Leaves out the example searches, for the empty library's compact intake. */
  compact?: boolean;
}

/** A secondary search entry point that sends nothing until the find route opens. */
export function PublicDataCard({ disabled, projectId, compact = false }: PublicDataCardProps) {
  const [query, setQuery] = useState('');
  function find(text: string) {
    if (!disabled && (compact || text.trim()))
      location.hash = formatAppRoute({ name: 'new', view: 'find', q: text, projectId });
  }
  return (
    <aside aria-label="Public data" className="shrink-0 border border-line bg-canvas lg:w-82">
      <div aria-hidden="true" className="-mx-px -mt-px grid h-1 grid-cols-4">
        <span className="bg-brand-bar" />
        <span className="bg-brand-point" />
        <span className="bg-brand-arc" />
        <span className="bg-brand-area" />
      </div>
      <div className="grid gap-3 p-4">
        <div className="grid gap-1">
          <h2 className="type-body-strong flex items-baseline justify-between text-ink">
            No data yet? <span className="type-caption text-muted">via OpenData</span>
          </h2>
          <p className="type-body text-ink-2">
            Search tables from the Census Bureau, BLS, the Fed and other agencies.
          </p>
        </div>
        <form
          aria-label="Search public data"
          className={compact ? 'grid gap-3' : 'flex gap-2'}
          onSubmit={(event) => {
            event.preventDefault();
            find(query);
          }}
        >
          <TextField
            label="Search public data"
            maxLength={FIND_QUERY_LIMIT}
            placeholder="Rent by state since 2015"
            value={query}
            onChange={setQuery}
            isDisabled={disabled}
          />
          <div>
            <Button type="submit" isDisabled={disabled}>
              {compact ? 'Find public data' : 'Search'}
            </Button>
          </div>
        </form>
        {!compact && (
          <ul className="border-b border-line">
            {EXAMPLE_SEARCHES.map((example) => (
              <li key={example} className="border-t border-line">
                <AriaButton
                  isDisabled={disabled}
                  onPress={() => find(example)}
                  className="type-body min-h-control w-full cursor-pointer text-left text-ink-2 transition-chrome data-hovered:bg-panel data-focus-visible:focus-ring data-disabled:cursor-not-allowed data-disabled:text-muted"
                >
                  {example}
                </AriaButton>
              </li>
            ))}
          </ul>
        )}
        <p className="type-caption text-muted">{SEARCH_SENT_TO_OPENDATA_COPY}</p>
      </div>
    </aside>
  );
}
