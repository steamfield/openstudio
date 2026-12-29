/** Binds a single OpenData authorization to the initiating session and draft. */
import type { useKeyScope } from '../assistant/keys/use-key-scope';
import { ConnectError } from './connect';
import { type FindDataRequest, isFindDataRequest } from './request';

/** The question to restore after returning to the originating surface. */
export type ConnectResume =
  | { surface: 'chart'; chartId: string; request: FindDataRequest }
  | { surface: 'search'; question: string };

/** Persisted with the verifier, independently of the optional saved question. */
export interface AttemptIdentity {
  id: string;
  startedAt: number;
  library: string;
  owner: string;
  chartId: string | null;
}

const mismatch = 'OpenData connection did not match this tab. Connect again.';
type Scope = ReturnType<typeof useKeyScope>;

/** Creates one cancellable permission to exchange and store a returned key.
 * @throws ConnectError if the library session or destination cannot be verified.
 */
export function beginAttempt(scope: Scope, id: string, startedAt: number, saved = false) {
  if (!scope?.current(saved)) throw new ConnectError(mismatch);
  const { library, owner, chartId } = scope;
  const identity: AttemptIdentity = { id, startedAt, library, owner, chartId };
  const controller = new AbortController();
  const { signal } = controller;
  function current() {
    return !signal.aborted && scope?.current(saved) === true;
  }
  async function verify() {
    if (!current() || !(await scope?.signedIn(signal, saved)) || !current())
      throw new ConnectError(
        'OpenStudio could not verify this session. Sign in and connect OpenData again.',
      );
  }
  return { identity, startedAt, controller, signal, current, verify };
}

/** A live attempt, including the checks used by the key vault. */
export type ConnectAttempt = ReturnType<typeof beginAttempt>;

/** Reclaims a saved handoff only in the session and draft that started it.
 * @throws ConnectError for an invalid or foreign handoff.
 */
export function resumeAttempt(scope: Scope, saved: unknown, state: string): ConnectAttempt {
  if (
    !scope ||
    !saved ||
    typeof saved !== 'object' ||
    !('id' in saved) ||
    saved.id !== state ||
    !('library' in saved) ||
    saved.library !== scope.library ||
    !('owner' in saved) ||
    saved.owner !== scope.owner ||
    !('chartId' in saved) ||
    saved.chartId !== scope.chartId ||
    !('startedAt' in saved) ||
    typeof saved.startedAt !== 'number' ||
    !Number.isSafeInteger(saved.startedAt) ||
    saved.startedAt < 0
  )
    throw new ConnectError(mismatch);
  return beginAttempt(scope, state, saved.startedAt, true);
}

/** Reads a saved question separately so a damaged question does not waste a valid code.
 * @throws ConnectError when the saved question is unreadable or for another draft.
 */
export function readResume(text: string, chartId: string | null): ConnectResume {
  const unreadable = 'The saved OpenData request could not be read. Start again.';
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new ConnectError(unreadable, { cause });
  }
  if (value && typeof value === 'object' && 'surface' in value) {
    if (
      chartId === null &&
      value.surface === 'search' &&
      'question' in value &&
      typeof value.question === 'string'
    )
      return { surface: 'search', question: value.question };
    if (
      chartId !== null &&
      value.surface === 'chart' &&
      'chartId' in value &&
      value.chartId === chartId &&
      'request' in value &&
      isFindDataRequest(value.request)
    )
      return { surface: 'chart', chartId, request: value.request };
  }
  throw new ConnectError(unreadable);
}
