/** The fallback shown when the editor cannot render a chart. */

import type { StoreLocation } from '@openstudio/library/location';
import type { JSX } from 'react';
import { storeWords } from '../charts/store-words';
import { Button } from '../ui';

/** Props for {@link RecoveryScreen}. */
export interface RecoveryScreenProps {
  /** Why a recovery action failed, or ''. */
  message: string;
  /** Where the saved chart lives. */
  location: StoreLocation;
  /** Downloads the saved chart from the library. */
  onDownloadDraft(): void;
  /** Opens a separate chart based on the example. */
  onRestart(): void;
}

/** RecoveryBoundary's fallback screen. */
export function RecoveryScreen({
  message,
  location,
  onDownloadDraft,
  onRestart,
}: RecoveryScreenProps): JSX.Element {
  return (
    <main className="type-body min-h-full bg-canvas px-4 py-8 text-ink sm:px-8">
      <div className="mx-auto flex max-w-160 flex-col items-start gap-4">
        <h1 className="type-headline">The editor could not display this document</h1>
        <p className="type-body-large text-ink-2">{storeWords(location).recovery}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onPress={onDownloadDraft}>
            Download saved chart
          </Button>
          <Button onPress={onRestart}>Restart with an example</Button>
          <Button variant="ghost" href="#/">
            Open library
          </Button>
        </div>
        <output className="type-body text-danger">{message}</output>
      </div>
    </main>
  );
}
