/**
 * The geography picker's list of sets: a single-choice listbox, narrowed by the search text, where
 * each row shows the set's name, how many of the table's places it matches, a check when selected, and a second
 * line naming what the set's names are and where its boundaries come from. For symbols placed by
 * coordinates the count is how many rows fall inside the set.
 */

import type { BundledGeographyId } from '@openstudio/core/geography/types';
import { groupedCount } from '@openstudio/core/geography/wording';
import type { JSX } from 'react';
import { ListBox, ListBoxItem } from 'react-aria-components';
import { classes, Icon, Working } from '../../../ui';
import type { PickerCount, PickerSet } from './geography-ranking';

/** Props for {@link GeographySetList}. */
export interface GeographySetListProps {
  /** The sets to list by id and name, which show before their name tables load. */
  sets: readonly Pick<PickerSet, 'id' | 'name'>[];
  /** The search text; rows whose name does not contain it are hidden. */
  query: string;
  selected: BundledGeographyId | undefined;
  /** The set whose boundaries load for the last press; its row shows Loading for its count. */
  pending: BundledGeographyId | undefined;
  /**
   * Per set, its matched places out of the table's distinct places (as Match counts them), or the
   * rows inside it for symbols placed by coordinates; undefined when there is nothing to count.
   */
  counts:
    | Partial<Record<BundledGeographyId, PickerCount>>
    | Partial<Record<BundledGeographyId, number>>
    | undefined;
  /** How many rows the table has, for "3 of 5 rows inside". */
  rows: number;
  onSelect: (id: BundledGeographyId) => void;
}

/** What each set's names are and where its boundaries come from, as the row's second line. */
const SET_LINES: Record<BundledGeographyId, string> = {
  'world-countries': 'Country names or codes. Source: Natural Earth',
  'us-states': 'State names, postal codes or Census codes. Source: US Census Bureau',
  'us-counties': 'Census codes, or county and state names. Source: US Census Bureau',
  'europe-countries': 'Country names or codes. Source: Natural Earth',
};

// As in Select and PalettePicker: hover takes the panel fill and ink text, and only the selected
// row adds weight 600 and the check, so a hovered row never reads as chosen. Keyboard focus draws
// the inset ring.
const ROW_CLASSES =
  'grid cursor-pointer gap-0.5 px-2 py-2 text-ink-2 outline-none transition-chrome ' +
  'data-hovered:bg-panel data-hovered:text-ink data-selected:bg-panel data-selected:text-ink ' +
  'data-focus-visible:focus-ring-inset';

/** A set's count as its row shows it, digits grouped: "3,231 of 3,231 match", or "All 30 rows inside". */
function countLine(counted: PickerCount | number, rows: number): string {
  if (typeof counted !== 'number') {
    const { matched, places } = counted;
    if (counted.gap) return `${groupedCount(counted.gap.drawn)} of ${groupedCount(places)} drawn`;
    return matched === 0
      ? 'None match'
      : `${groupedCount(matched)} of ${groupedCount(places)} match`;
  }
  const [part, whole] = [groupedCount(counted), groupedCount(rows)];
  if (counted === 0) return 'No rows inside';
  return counted === rows ? `All ${whole} rows inside` : `${part} of ${whole} rows inside`;
}

/** The bundled sets as a single-choice list named "Geographies", narrowed by the search text. */
export function GeographySetList({
  sets,
  query,
  selected,
  pending,
  counts,
  rows,
  onSelect,
}: GeographySetListProps): JSX.Element {
  const needle = query.trim().toLowerCase();
  const shown = sets.filter(({ name }) => name.toLowerCase().includes(needle));
  return (
    <ListBox
      aria-label="Geographies"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={selected ? [selected] : []}
      onSelectionChange={(keys) => {
        const [key] = keys === 'all' ? [] : [...keys];
        if (key !== undefined) onSelect(key as BundledGeographyId);
      }}
      className="-mx-2 grid border-y border-line py-1 outline-none"
      renderEmptyState={() => (
        <p className="type-body px-2 py-2 text-muted">No geography matches.</p>
      )}
    >
      {shown.map((set) => {
        const count = counts?.[set.id];
        const matched = typeof count === 'number' ? count : count?.matched;
        return (
          <ListBoxItem key={set.id} id={set.id} textValue={set.name} className={ROW_CLASSES}>
            {({ isSelected }) => (
              <>
                {/* The check has its own column after the count, so every count ends in one line. */}
                <span className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                  <span className={isSelected ? 'type-body-strong' : 'type-body'}>{set.name}</span>
                  <span className={classes('type-caption', matched ? 'text-ink' : 'text-muted')}>
                    {pending === set.id ? (
                      <Working label="Loading" live={false} />
                    ) : (
                      count !== undefined && countLine(count, rows)
                    )}
                  </span>
                  <span className="flex w-icon justify-end">
                    {isSelected && <Icon name="check" />}
                  </span>
                </span>
                {!isSelected && typeof count === 'object' && count.gap && (
                  <span className="type-caption">{count.gap.message}</span>
                )}
                <span className="type-caption text-muted">{SET_LINES[set.id]}</span>
              </>
            )}
          </ListBoxItem>
        );
      })}
    </ListBox>
  );
}
