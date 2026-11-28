import type { JSX } from 'react';
import { Button } from '../ui';

/**
 * Lane g. What RecoveryBoundary shows after an unexpected render failure, so the
 * author can keep the saved draft.
 *
 * Contract:
 * - A `<main data-ui>` with a `type-headline` heading "The editor could not
 *   display this document" and the copy from RecoveryBoundary.tsx:37-42.
 * - A primary Button "Download saved draft" that calls `onDownloadDraft`, and a
 *   secondary Button "Restart with an example" that calls `onRestart`.
 * - An `<output>` holding `message`, which says why a download did not happen.
 * - It renders outside the editor's provider, so it reads nothing from `useEditor()`.
 *
 * No product path reaches this screen today; no test covers it.
 */

/** Props for {@link RecoveryScreen}. */
export interface RecoveryScreenProps {
  /** Why the last download did not happen, or ''. */
  message: string;
  /** Downloads the browser's saved draft. */
  onDownloadDraft(): void;
  /** Starts again from the example, keeping a recovery copy of the draft. */
  onRestart(): void;
}

/** RecoveryBoundary's fallback screen. */
export function RecoveryScreen({
  message,
  onDownloadDraft,
  onRestart,
}: RecoveryScreenProps): JSX.Element {
  return (
    <main data-ui className="type-body min-h-screen bg-canvas px-4 py-8 text-ink sm:px-8">
      <div className="mx-auto flex max-w-160 flex-col items-start gap-4">
        <h1 className="type-headline m-0 tracking-headline">
          The editor could not display this document
        </h1>
        <p className="type-body-large m-0 text-ink-2">
          Download the saved draft for recovery, or restart with an example. Restarting preserves a
          recovery copy before automatic saving resumes. If the browser cannot preserve it,
          automatic saving stays disabled and you can download your new project.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onPress={onDownloadDraft}>
            Download saved draft
          </Button>
          <Button onPress={onRestart}>Restart with an example</Button>
        </div>
        <output className="type-body text-danger">{message}</output>
      </div>
    </main>
  );
}
