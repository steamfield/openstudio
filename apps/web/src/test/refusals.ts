/** Supplies instances of the exported core, store and theme refusal classes. */
import { EmbedRefusedError } from '@openstudio/core/embed-document';
import {
  CellReadError,
  GeographyLoadError,
  ImportRefusedError,
  ProjectFormatError,
} from '@openstudio/core/errors';
import { FontFileError } from '@openstudio/core/theme/files';
import { ThemeFormatError } from '@openstudio/core/theme/parse';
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
import { PublishRefusedError, StaleVersionError } from '@openstudio/library/publishing';
import {
  StaleThemeError,
  ThemeAssetMissingError,
  ThemeNotAllowedError,
  ThemeNotFoundError,
} from '@openstudio/library/theme-errors';

/** One instance per exported error class, keyed by its constructor's export name. */
export const refusals = {
  ProjectFormatError: new ProjectFormatError('The project is invalid.'),
  CellReadError: new CellReadError('The cell is invalid.'),
  ImportRefusedError: new ImportRefusedError('The import is too large.'),
  PublishRefusedError: new PublishRefusedError('publish_off'),
  StaleVersionError: new StaleVersionError(2),
  EmbedRefusedError: new EmbedRefusedError('Region'),
  GeographyLoadError: new GeographyLoadError('US states'),
  StoreFullError: new StoreFullError('No space.'),
  StaleWriteError: new StaleWriteError('The chart changed.', null),
  StoreUnavailableError: new StoreUnavailableError('Storage failed.'),
  StoreStoppedError: new StoreStoppedError('Connection stopped.'),
  SignedOutError: new SignedOutError('Sign in again.'),
  ForbiddenError: new ForbiddenError('Your role does not allow this.'),
  StoreFolderChangedError: new StoreFolderChangedError(),
  ChartNotFoundError: new ChartNotFoundError('missing-chart'),
  StaleThemeError: new StaleThemeError('The theme changed.', null),
  ThemeNotFoundError: new ThemeNotFoundError('missing-theme'),
  ThemeNotAllowedError: new ThemeNotAllowedError(),
  ThemeAssetMissingError: new ThemeAssetMissingError(['missing-font']),
  FontFileError: new FontFileError('not-woff2', 'Choose a WOFF2 font.'),
  ThemeFormatError: new ThemeFormatError('The theme is invalid.'),
};
