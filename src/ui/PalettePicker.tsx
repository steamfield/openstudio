/** Palette selection contract for the Refine inspector. */
import type { ReactNode } from 'react';

/** Named color strips and the controlled palette choice. @throws Never. */
export interface PalettePickerProps {
  label: string;
  options: readonly { id: string; name: string; colors: readonly string[] }[];
  value: string;
  onChange(id: string): void;
}

/** Chooses a named palette. @throws {Error} Until the palette picker is implemented. */
export function PalettePicker(_props: PalettePickerProps): ReactNode {
  throw new Error('not implemented');
}
