/** Keyboard selection for one gallery group of chart-type tiles. */

import { type ReactNode, useId } from 'react';
import { GridList, GridListItem } from 'react-aria-components';
import { TileFace } from './TileFace';

/**
 * Props for a gallery group with a selected tile and focusable refusal reasons.
 * @throws Nothing.
 */
export interface TileGridProps<K extends string> {
  label: string;
  tiles: readonly {
    id: K;
    name: string;
    thumbnail: ReactNode;
    hint?: string;
    disabledReason?: string;
    /** A message describing a failed press. Interactive recovery controls belong outside the grid. */
    feedback?: { descriptionId: string; content?: ReactNode };
    /** True for a tile that opens a dialog to finish the choice, such as a map's geography picker. */
    opensDialog?: boolean;
  }[];
  selected: K | null;
  onSelect(id: K): void;
}

/**
 * Renders one labelled grid with three tiles per row and focusable refusal reasons.
 * @throws Propagates errors thrown by onSelect.
 */
export function TileGrid<K extends string>({ label, tiles, selected, onSelect }: TileGridProps<K>) {
  const descriptionId = useId();
  return (
    <GridList
      aria-label={label}
      layout="grid"
      selectionMode="single"
      disabledBehavior="selection"
      disallowEmptySelection
      selectedKeys={selected === null ? [] : [selected]}
      disabledKeys={tiles
        .filter((tile) => tile.disabledReason !== undefined)
        .map((tile) => tile.id)}
      className="grid grid-cols-3 gap-2"
    >
      {tiles.map((tile, index) => (
        <TileRow
          key={tile.id}
          tile={tile}
          descriptionId={`${descriptionId}-${index}`}
          onSelect={onSelect}
        />
      ))}
    </GridList>
  );
}

/** Keeps refusal semantics on the row when React Aria disables only selection. */
function TileRow<K extends string>({
  tile,
  descriptionId,
  onSelect,
}: {
  tile: TileGridProps<K>['tiles'][number];
  descriptionId: string;
  onSelect: TileGridProps<K>['onSelect'];
}) {
  const isDisabled = tile.disabledReason !== undefined;
  return (
    <GridListItem
      id={tile.id}
      textValue={tile.name}
      aria-label={tile.name}
      className="chart-type-tile"
      onPress={() => {
        if (!isDisabled) onSelect(tile.id);
      }}
      render={(props) => (
        <div
          {...props}
          aria-disabled={isDisabled}
          aria-haspopup={tile.opensDialog ? 'dialog' : undefined}
          aria-describedby={isDisabled ? descriptionId : tile.feedback?.descriptionId}
        />
      )}
    >
      <TileFace
        name={tile.name}
        thumbnail={tile.thumbnail}
        caption={tile.disabledReason ?? tile.hint}
        captionId={descriptionId}
        hideCaption
      />
      {tile.feedback?.content}
    </GridListItem>
  );
}
