import { FontFileError } from '@openstudio/core/theme/files';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
import { StoreFullError } from '@openstudio/library/errors';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '../store/theme-errors';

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
  console.error('The theme action failed.', cause);
  return 'The theme could not be saved. Try again.';
}
