/**
 * The sentence a failed library action shows. Known store failures and format
 * refusals have fixed text; anything else gets a generic next step, never the
 * raw message.
 */

import { ImportRefusedError, ProjectFormatError } from '../core/errors';
import {
  ChartNotFoundError,
  StaleWriteError,
  StoreFullError,
  StoreUnavailableError,
} from '../store/errors';
import { ChartLockedError } from './library-actions';

const GENERIC_NEXT_STEP = 'Reload the page and try again.';

/**
 * What went wrong and what to do next for `cause`, as one fixed sentence
 * (a format refusal's own message, which is already written for the author).
 */
export function libraryFailureDetail(cause: unknown): string {
  if (cause instanceof StoreFullError)
    return 'This browser is out of space. Download a project or delete charts to free space.';
  if (cause instanceof StoreUnavailableError)
    return 'This browser could not use its chart storage. Reload the page and try again.';
  if (cause instanceof StaleWriteError)
    return 'This chart changed in another tab. Refresh the list and try again.';
  if (cause instanceof ChartNotFoundError)
    return 'This chart is no longer in this browser. Refresh the list.';
  if (cause instanceof ChartLockedError) return cause.message;
  if (cause instanceof ProjectFormatError || cause instanceof ImportRefusedError)
    return cause.message;
  return GENERIC_NEXT_STEP;
}
