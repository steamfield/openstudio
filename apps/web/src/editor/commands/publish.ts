/**
 * Publishing the open chart from an accounts server: saving first so the server builds the
 * revision this tab acknowledged, what the top bar says about the publication, and the sentence
 * a failed publish or takedown shows.
 */
import type { StudioProject } from '@openstudio/core/project';
import { publishedFingerprint } from '@openstudio/core/published-folder';
import { StaleWriteError, StoreUnavailableError } from '@openstudio/library/errors';
import { type PublishStatus, StaleVersionError } from '@openstudio/library/publishing';
import type { ChartMeta } from '@openstudio/library/types';
import { statusFor } from '@openstudio/library/wire';
import type { PublishingClient } from '../../accounts/use-publication';

/** What the top bar shows beside the save state; null when the live version matches. */
export type PublicationBadge = 'Not published' | 'Unpublished changes' | null;

/**
 * The top bar's publication badge for `project`, the editor's current project. Comparing its
 * fingerprint here, rather than the server's `changed`, follows unsaved edits, undo and outside
 * reloads at once.
 */
export function publicationBadge(
  publication: PublishStatus,
  project: StudioProject,
): PublicationBadge {
  if (!publication.published) return publication.enabled ? 'Not published' : null;
  return publication.fingerprint === publishedFingerprint(project) ? null : 'Unpublished changes';
}

/** A failed publish or takedown, sorted by what the editor does about it. */
export type PublishFailure =
  /** A save this tab has not seen: the editor shows its usual conflict notice. */
  | { kind: 'conflict'; current: ChartMeta }
  /** Someone published or took the chart down first: the card reloads the status. */
  | { kind: 'stale-version'; message: string }
  | { kind: 'failed'; message: string };

const DELETED = 'This chart was deleted, so it cannot be published.';
const FIXED_FAILURE = 'The server did not finish. Try again.';

/**
 * The sentence for a failed publishing request: the server's or the store's own words when they
 * were written for an author, else a fixed sentence, with the unexpected error logged.
 */
export function publishingMessage(error: unknown): string {
  if (error instanceof StoreUnavailableError) return error.message;
  const refusal = statusFor(error, { conditional: true });
  if (refusal) return refusal.message;
  console.error('Could not reach the chart’s publication.', error);
  return FIXED_FAILURE;
}

/** Sorts an error from Publish or Unpublish by what the editor does next. */
export function publishFailure(error: unknown): PublishFailure {
  if (error instanceof StaleWriteError && error.current)
    return { kind: 'conflict', current: error.current };
  if (error instanceof StaleWriteError) return { kind: 'failed', message: DELETED };
  if (error instanceof StaleVersionError) return { kind: 'stale-version', message: error.message };
  return { kind: 'failed', message: publishingMessage(error) };
}

/** What publishing needs from the open editor. */
export interface PublishDeps {
  client: PublishingClient;
  chartId: string;
  /** Saves any pending edit; resolves false when it could not. */
  flush(): Promise<boolean>;
  /** The revision this tab's open project was last saved or reloaded at. */
  revision(): number;
}

/** The result of {@link publishSaved}. */
export type PublishOutcome =
  | { status: 'published'; publication: PublishStatus }
  /** The pending edit did not save; the save's own notice says why. */
  | { status: 'unsaved' };

/**
 * Saves the open chart, then publishes the revision this tab acknowledged. It never asks the
 * store for the latest revision, which could be a colleague's save this tab has not shown.
 * @throws {StaleWriteError} When the chart was saved elsewhere after this tab's revision (412).
 * @throws {StaleVersionError} When the publication moved past `expectedVersion`.
 * @throws {PublishRefusedError} When the server refuses, such as a quota or publishing turned off.
 */
export async function publishSaved(
  deps: PublishDeps,
  input: { expectedVersion: number; noindex: boolean },
): Promise<PublishOutcome> {
  if (!(await deps.flush())) return { status: 'unsaved' };
  const publication = await deps.client.publish(deps.chartId, deps.revision(), input);
  return { status: 'published', publication };
}
