/** Contract for one keyboard grid of chart-type tiles. */

import type { ReactNode } from 'react';

/** Props for a gallery group with a selected tile and focusable refusal reasons. */
export interface TileGridProps<K extends string> {
  label: string;
  tiles: readonly {
    id: K;
    name: string;
    thumbnail: ReactNode;
    hint?: string;
    disabledReason?: string;
  }[];
  selected: K | null;
  onSelect(id: K): void;
}

/** Renders one gallery group; the scaffold has no visible grid yet. */
export function TileGrid<K extends string>(_props: TileGridProps<K>): null {
  return null;
}
