/** Translates refused theme actions into location-specific notices. */
import { FontFileError } from '@openstudio/core/theme/files';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import {
  SignedOutError,
  StoreFolderChangedError,
  StoreFullError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import type { StoreLocation } from '@openstudio/library/location';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';
import { themeWords } from '../themes/theme-words';

/** Explains a theme refusal and logs unexpected failures. */
export function themeFailure(
  cause: unknown,
  location: StoreLocation = { kind: 'browser' },
): string {
  const words = themeWords(location);
  if (cause instanceof SignedOutError || cause instanceof StoreFolderChangedError)
    return cause.message;
  if (cause instanceof StaleThemeError)
    return cause.current ? words.changed : 'This theme was already deleted.';
  if (cause instanceof ThemeNotFoundError) return 'This theme was already deleted.';
  if (cause instanceof StoreFullError) return words.full;
  if (
    cause instanceof ThemeFormatError ||
    cause instanceof ThemeNotAllowedError ||
    cause instanceof ThemeAssetMissingError ||
    cause instanceof FontFileError
  )
    return cause.message;
  if (cause instanceof StoreUnavailableError) return words.unavailable;
  console.error('The theme action failed.', cause);
  return 'The theme action failed. Reload the page and try again.';
}
