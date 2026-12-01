import type { StudioTheme } from '@openstudio/core/theme/types';
export interface ImportThemeDialogProps {
  isOpen: boolean;
  onOpenChange(isOpen: boolean): void;
  /** After a theme was added, replaced or copied. */
  onImported(theme: StudioTheme): void;
}
export function ImportThemeDialog(_props: ImportThemeDialogProps): never {
  throw new Error('Not implemented: ImportThemeDialog');
}
