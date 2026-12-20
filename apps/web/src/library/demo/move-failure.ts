/** The sentence shown when Move to my account fails, naming which side refused and what to do. */
import { ChartNotFoundError } from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
} from '@openstudio/library/theme-errors';
import { libraryFailureDetail } from '../../charts/library-failure';
import { ThemeTransferRefusedError } from '../../themes/transfer';

const GONE = 'This chart is no longer in this browser.';

/** What went wrong with a copy into `location`, as one sentence for the author. */
export function moveFailureDetail(cause: unknown, location: StoreLocation): string {
  if (cause instanceof ChartNotFoundError) return GONE;
  if (cause instanceof ThemeAssetMissingError)
    return `${cause.message} The chart was not copied, so it doesn’t go without its fonts.`;
  if (
    cause instanceof ThemeTransferRefusedError ||
    cause instanceof ThemeNotAllowedError ||
    cause instanceof StaleThemeError
  )
    return cause.message;
  console.error('Could not move the chart to the account.', cause);
  return libraryFailureDetail(cause, location);
}
