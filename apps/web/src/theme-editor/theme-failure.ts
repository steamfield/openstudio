import { FontFileError } from '@openstudio/core/theme/files';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { StoreFullError, StoreUnavailableError } from '@openstudio/library/errors';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';

export function themeFailure(cause: unknown): string {
  if (cause instanceof StaleThemeError)
    return cause.current
      ? 'This theme was changed in another tab.'
      : 'This theme was already deleted.';
  if (cause instanceof ThemeNotFoundError) return 'This theme was already deleted.';
  if (cause instanceof StoreFullError)
    return 'The theme was not saved. This browser is out of space; delete charts or themes.';
  if (
    cause instanceof ThemeFormatError ||
    cause instanceof ThemeNotAllowedError ||
    cause instanceof ThemeAssetMissingError ||
    cause instanceof FontFileError
  )
    return cause.message;
  if (cause instanceof StoreUnavailableError)
    return 'Themes cannot be saved in this browser right now. Reload the page to try again.';
  console.error('The theme action failed.', cause);
  return 'The theme action failed. Reload the page and try again.';
}
