/** What the Data step shows on reopening a public-data draft that has no rows yet. */
import type { JSX } from 'react';
import { Button } from '../ui';
import type { FindDataRequest } from './request';

/** Props for {@link ResumeFindData}. */
export interface ResumeFindDataProps {
  request: FindDataRequest;
  onResume(): void;
  onDiscard(): void;
}

/** Offers to resume the search this tab kept for the chart, without sending it. */
export function ResumeFindData({ request, onResume, onDiscard }: ResumeFindDataProps): JSX.Element {
  const name = request.summary.name;
  return (
    <section aria-label="Saved data search" className="flex flex-col gap-2 p-8">
      <h2 className="type-headline-small truncate text-ink" title={`Waiting for data from ${name}`}>
        Waiting for data from {name}
      </h2>
      <p className="type-body-large max-w-measure text-ink-2">
        This tab kept the search you started for this chart. Resume it in the assistant panel, or
        discard it and paste a table or choose Import data.
      </p>
      <div className="flex gap-2">
        <Button variant="primary" onPress={onResume}>
          Resume search
        </Button>
        <Button onPress={onDiscard}>Discard search</Button>
      </div>
    </section>
  );
}

/** Explains why the author needs to ask again on this device. */
export const MISSING_QUESTION =
  'This browser does not have your original question. Choose a dataset and ask again.';

/** Points a draft whose search could not be restored at a fresh search or an import. */
export function SearchAgain({ href }: { href?: string }): JSX.Element {
  return (
    <section aria-label="Data search unavailable" className="flex flex-col gap-2 p-8">
      <h2 className="type-headline-small text-ink">This chart is waiting for data</h2>
      {href && (
        <>
          <p className="type-body-large max-w-measure text-ink-2">{MISSING_QUESTION}</p>
          <p className="type-body-large max-w-measure text-ink-2">
            You can also paste a table or choose Import data to fill this chart.
          </p>
          <div className="flex gap-2">
            <Button href={href}>Search public data</Button>
          </div>
        </>
      )}
    </section>
  );
}
