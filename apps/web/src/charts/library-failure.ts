/**
 * The sentence a failed library action shows. Known store failures and format
 * refusals have fixed text; anything else gets a generic next step, never the
 * raw message.
 */

import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import {
  ChartNotFoundError,
  ForbiddenError,
  SignedOutError,
  StaleWriteError,
  StoreFolderChangedError,
  StoreFullError,
  StoreStoppedError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import { type StoreLocation, served } from '@openstudio/library/location';
import { ProjectError } from '@openstudio/library/projects';
import { ChartLockedError } from './library-actions';
import { storeWords } from './store-words';

const GENERIC_NEXT_STEP = 'Reload the page and try again.';

/**
 * What went wrong and what to do next for `cause`, as one fixed sentence
 * (a format refusal's own message, which is already written for the author).
 */
export function libraryFailureDetail(cause: unknown, location: StoreLocation): string {
  const words = storeWords(location);
  if (cause instanceof ForbiddenError || (cause instanceof SignedOutError && served(location)))
    return cause.message;
  if (cause instanceof StoreFullError) return words.libraryFull;
  if (cause instanceof StoreFolderChangedError) return cause.message;
  if (cause instanceof StoreStoppedError && served(location)) return words.libraryStopped;
  if (cause instanceof StoreUnavailableError) return words.libraryFailed;
  if (cause instanceof StaleWriteError) return words.libraryConflict;
  if (cause instanceof ChartNotFoundError) return words.libraryMissing;
  if (cause instanceof ProjectError) return cause.message;
  if (cause instanceof ChartLockedError) return cause.message;
  if (cause instanceof ProjectFormatError || cause instanceof ImportRefusedError)
    return cause.message;
  return GENERIC_NEXT_STEP;
}
