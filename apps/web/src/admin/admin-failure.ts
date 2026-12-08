/** Presents account refusals and logs unexpected failures at the admin UI boundary. */
import { ForbiddenError, SignedOutError } from '@openstudio/library/errors';
import { AccountError } from '../accounts/api';

/** Preserves expected refusal messages and records the original unexpected error. */
export function adminFailure(cause: unknown): string {
  if (
    cause instanceof AccountError ||
    cause instanceof SignedOutError ||
    cause instanceof ForbiddenError
  )
    return cause.message;
  console.error('Admin request failed.', cause);
  return 'OpenStudio could not complete the request. Try again, or reload the page.';
}
