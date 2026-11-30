/** Keyboard selection for one gallery group of chart-type tiles. */

import { type ReactNode, useId } from 'react';
import { GridList, GridListItem } from 'react-aria-components';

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
  }[];
  selected: K | null;
  onSelect(id: K): void;
}

const TILE_CLASSES =
  'type-caption grid min-w-0 cursor-pointer gap-2 rounded-xs border border-line ' +
  'bg-canvas p-2 text-left text-ink-2 transition-chrome pointer-coarse:min-h-control ' +
  'data-hovered:border-line-strong data-hovered:text-ink ' +
  'data-selected:border-accent data-selected:text-ink ' +
  'data-focus-visible:focus-ring ' +
  'aria-disabled:cursor-not-allowed aria-disabled:border-line aria-disabled:bg-panel aria-disabled:text-muted';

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
      className={TILE_CLASSES}
      onPress={() => {
        if (!isDisabled) onSelect(tile.id);
      }}
      render={(props) => (
        <div
          {...props}
          aria-disabled={isDisabled || undefined}
          aria-describedby={isDisabled ? descriptionId : undefined}
        />
      )}
    >
      <TileContent tile={tile} descriptionId={descriptionId} />
    </GridListItem>
  );
}

/** Shows the thumbnail, name and the refusal reason in place of any hint. */
function TileContent<K extends string>({
  tile,
  descriptionId,
}: {
  tile: TileGridProps<K>['tiles'][number];
  descriptionId: string;
}) {
  const caption = tile.disabledReason ?? tile.hint;
  return (
    <>
      <span aria-hidden="true" className="block h-14 [&_svg]:size-full">
        {tile.thumbnail}
      </span>
      <span className="flex flex-col">
        <span className="type-label">{tile.name}</span>
        {caption && (
          <span id={descriptionId} aria-hidden="true" className="text-muted">
            {caption}
          </span>
        )}
      </span>
    </>
  );
}
