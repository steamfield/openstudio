/**
 * Reads the server's answer about a chart's last agent edit and words a failed read. The server
 * keeps one batch per chart while it runs; this module only checks the answer's shape and picks
 * the sentence the dialog shows, so it holds no I/O.
 */

import { isPlainObject } from '@openstudio/core/project-format/fields';
import {
  ChartNotFoundError,
  ForbiddenError,
  StoreFolderChangedError,
  StoreStoppedError,
} from '@openstudio/library/errors';

/** One committed agent batch as the server describes it. */
export interface LastAgentEdit {
  /** The chart revision the batch was saved as. */
  revision: number;
  /** The client name the agent reported for itself; the server does not verify it. */
  client: string;
  /** Safe descriptions of the batch's changes, in the order they were applied. */
  changes: string[];
}

/** What a read found: the last batch, or null when the server holds none for the chart. */
export type LastAgentEditReading = { ok: true; edit: LastAgentEdit | null } | { ok: false };

/** Shown when the server's answer is not the shape this editor reads. */
export const UNREADABLE_EDIT = 'OpenStudio sent a last agent edit it could not read. Try again.';
/** Shown for a failure the editor has no sentence of its own for. */
export const READ_FAILED = 'OpenStudio could not read the last agent edit. Try again.';
/** Shown when the chart is gone from the server. */
export const CHART_GONE = 'This chart is no longer available. Go back to all charts.';

/** The route below `/_studio/v1` that answers for chart `id`. */
export function lastAgentEditPath(id: string): string {
  return `/charts/${encodeURIComponent(id)}/last-agent-edit`;
}

function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isChangeList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((change) => typeof change === 'string' && change.trim() !== '')
  );
}

/**
 * Checks the server's `{ edit }` answer. A batch needs a positive whole revision, a nonblank client
 * name and at least one non-blank change; anything else is unreadable rather than shown in part.
 */
export function readLastAgentEdit(body: unknown): LastAgentEditReading {
  if (!isPlainObject(body) || !('edit' in body)) return { ok: false };
  const { edit } = body;
  if (edit === null) return { ok: true, edit: null };
  if (!isPlainObject(edit)) return { ok: false };
  const { revision, client, changes } = edit;
  if (
    !isRevision(revision) ||
    typeof client !== 'string' ||
    !client.trim() ||
    !isChangeList(changes)
  )
    return { ok: false };
  return { ok: true, edit: { revision, client, changes: [...changes] } };
}

/**
 * The sentence for a read that failed with `cause`. Access and connection refusals keep their
 * own message, which is already written for the author; anything else gets a fixed sentence.
 */
export function lastAgentEditFailure(cause: unknown): string {
  if (cause instanceof ChartNotFoundError) return CHART_GONE;
  if (
    cause instanceof ForbiddenError ||
    cause instanceof StoreStoppedError ||
    cause instanceof StoreFolderChangedError
  )
    return cause.message;
  return READ_FAILED;
}
