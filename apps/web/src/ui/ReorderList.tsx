/**
 * ReorderList: React Aria's GridList with `useDragAndDrop`, a list whose rows reorder by pointer
 * drag and by keyboard drag. Rows are hairline-separated option rows with a `dots-six-vertical`
 * drag handle; the dragged row takes the `panel` fill and the drop target is a 2px `accent` rule.
 * Knows nothing about what the rows hold.
 */

import { type JSX, type ReactNode, useId } from 'react';
import {
  Button as AriaButton,
  type DragAndDropHooks,
  DropIndicator,
  type DropTarget,
  GridList,
  GridListItem,
  type Key,
  useDragAndDrop,
} from 'react-aria-components';
import { Icon } from './Icon';

/** Props for {@link ReorderList}. @throws Never. */
export interface ReorderListProps<T> {
  /** The list's visible label above it and its accessible name, such as "Columns". */
  label: string;
  /** The rows, in order. */
  items: readonly T[];
  /** A stable key for a row. */
  getKey: (item: T) => string;
  /** The row's accessible name, such as a column's heading. Defaults to its key. */
  getTextValue?: (item: T) => string;
  /** The drag handle's accessible name, such as "Move Nevada". Defaults to React Aria's. */
  getHandleLabel?: (item: T) => string;
  /** Whether a row can be dragged; rows that cannot also take no drop below them. Defaults to all. */
  isDraggable?: (item: T) => boolean;
  /** The key of the row marked as chosen, such as the column whose settings are open. */
  selectedKey?: string | null;
  /**
   * Called when the reader chooses a draggable row by pressing it or with Enter or Space; rows
   * that cannot be dragged cannot be chosen. Without it no row can be chosen.
   */
  onSelect?: (item: T) => void;
  /** Called once per completed move with the row's old and new index in `items`. */
  onReorder: (from: number, to: number) => void;
  /** A row's content, after the drag handle. */
  children: (item: T) => ReactNode;
}

/** The chosen row keeps the `panel` fill a focused option row takes, at weight 600. */
const ROW_CLASSES =
  'option-row min-w-0 border-t border-t-line first:border-t-0 transition-chrome ' +
  'data-selected:bg-panel data-selected:type-body-strong data-selected:text-ink ' +
  'data-dragging:bg-panel data-focus-visible:focus-ring-inset';

const HANDLE_CLASSES =
  'flex size-8 shrink-0 cursor-grab items-center justify-center rounded-xs text-muted ' +
  'pointer-coarse:size-control data-focus-visible:focus-ring ' +
  'data-disabled:cursor-not-allowed data-disabled:opacity-40';

const DROP_INDICATOR_CLASSES = 'h-0.5 bg-accent outline-none';
const LABEL_CLASSES = 'type-label text-ink-2';

/** The index `onReorder` reports for a row at `from` dropped next to the row at `target`. */
function reorderedIndex(from: number, target: number, position: 'before' | 'after'): number {
  if (position === 'before') return from < target ? target - 1 : target;
  return from < target ? target : target + 1;
}

/** The drag handle: the keyboard and screen reader way to start a drag. Disabled on fixed rows. */
function DragHandle({ isDisabled, label }: { isDisabled: boolean; label?: string }): JSX.Element {
  return (
    <AriaButton slot="drag" aria-label={label} isDisabled={isDisabled} className={HANDLE_CLASSES}>
      <Icon name="dots-six-vertical" />
    </AriaButton>
  );
}

/**
 * React Aria's hooks with dragging turned off for rows `isFixed` names. The original hook still
 * runs for every row so the hook order stays the same when a row changes between kinds.
 */
function withFixedRows<T>(
  hooks: DragAndDropHooks<T>,
  isFixed: (key: Key) => boolean,
): DragAndDropHooks<T> {
  const { useDraggableItem } = hooks;
  if (!useDraggableItem) return hooks;
  return {
    ...hooks,
    useDraggableItem(props, state) {
      const draggable = useDraggableItem(props, state);
      if (!isFixed(props.key)) return draggable;
      return { ...draggable, dragProps: { draggable: 'false' }, isDragging: false };
    },
  };
}

/** A list of rows the reader reorders by pointer or keyboard drag. @throws Never. */
export function ReorderList<T>({
  label,
  items,
  getKey,
  getTextValue = getKey,
  getHandleLabel,
  isDraggable = () => true,
  selectedKey,
  onSelect,
  onReorder,
  children,
}: ReorderListProps<T>): JSX.Element {
  const labelId = useId();
  const keys = items.map(getKey);
  const indexOf = (key: Key) => keys.indexOf(String(key));
  const isFixed = (key: Key) => {
    const index = indexOf(key);
    return index === -1 || !isDraggable(items[index]);
  };
  // The gap above the first fixed row is the last place a draggable row can go, and keyboard
  // navigation offers it as "before" that row rather than "after" the one above.
  const acceptsDrop = (target: DropTarget) => {
    if (target.type !== 'item') return false;
    if (!isFixed(target.key)) return true;
    const above = indexOf(target.key) - 1;
    return target.dropPosition === 'before' && above >= 0 && !isFixed(keys[above]);
  };
  const choose = (selection: 'all' | Set<Key>) => {
    if (selection === 'all') return;
    const [key] = selection;
    if (key !== undefined && !isFixed(key)) onSelect?.(items[indexOf(key)]);
  };

  const { dragAndDropHooks } = useDragAndDrop<T>({
    getItems: (dragged) => [...dragged].map((key) => ({ 'text/plain': String(key) })),
    getDropOperation: (target: DropTarget) => (acceptsDrop(target) ? 'move' : 'cancel'),
    renderDropIndicator: (target) => (
      <DropIndicator target={target} className={DROP_INDICATOR_CLASSES} />
    ),
    onReorder({ keys: dragged, target }) {
      const [key] = dragged;
      if (key === undefined || target.dropPosition === 'on') return;
      const from = indexOf(key);
      const to = reorderedIndex(from, indexOf(target.key), target.dropPosition);
      if (from !== to) onReorder(from, to);
    },
  });

  return (
    <div className="grid min-w-0 gap-1">
      <span id={labelId} className={LABEL_CLASSES}>
        {label}
      </span>
      <GridList
        aria-labelledby={labelId}
        items={items.map((item, index) => ({ item, key: keys[index] }))}
        dragAndDropHooks={withFixedRows(dragAndDropHooks, isFixed)}
        selectionMode={onSelect ? 'single' : 'none'}
        selectionBehavior="replace"
        disallowEmptySelection
        selectedKeys={selectedKey ? [selectedKey] : []}
        onSelectionChange={choose}
        disabledKeys={keys.filter(isFixed)}
        disabledBehavior="selection"
        className="grid min-w-0 border-y border-line outline-none"
      >
        {({ item, key }) => (
          <GridListItem id={key} textValue={getTextValue(item)} className={ROW_CLASSES}>
            <DragHandle isDisabled={isFixed(key)} label={getHandleLabel?.(item)} />
            {children(item)}
          </GridListItem>
        )}
      </GridList>
    </div>
  );
}
