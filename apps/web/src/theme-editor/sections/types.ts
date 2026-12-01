import type { StudioTheme } from '@openstudio/core/theme/types';
export interface ThemeSectionProps {
  theme: StudioTheme;
  disabled: boolean;
  onChange(theme: StudioTheme): void;
}
