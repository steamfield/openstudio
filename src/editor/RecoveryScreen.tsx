/** The fallback shown when the editor cannot render a chart. */

import type { JSX } from 'react';
import { Button } from '../ui';

/** Props for {@link RecoveryScreen}. */
export interface RecoveryScreenProps {
  /** Why a recovery action failed, or ''. */
  message: string;
  /** Downloads the saved chart from the library. */
  onDownloadDraft(): void;
  /** Opens a separate chart based on the example. */
  onRestart(): void;
}

/** RecoveryBoundary's fallback screen. */
export function RecoveryScreen({
  message,
  onDownloadDraft,
  onRestart,
}: RecoveryScreenProps): JSX.Element {
  return (
    <main className="type-body min-h-screen bg-canvas px-4 py-8 text-ink sm:px-8">
      <div className="mx-auto flex max-w-160 flex-col items-start gap-4">
        <h1 className="type-headline">The editor could not display this document</h1>
        <p className="type-body-large text-ink-2">
          Download the saved chart from this browser, or start a separate chart from an example.
        </p>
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
