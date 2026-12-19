/**
 * GridList: React Aria's GridList with single selection, for rows that each need their own action
 * button (a listbox option may not hold interactive content). Rows are hairline-separated option
 * rows; a row's More button (`overflow`) opens a menu. Knows nothing
 * about what the rows hold.
 */

import {
  type ComponentProps,
  type JSX,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import { GridList as AriaGridList, GridListItem } from 'react-aria-components';
import { Button } from './Button';
import { Menu } from './Menu';

/** One item of a row's More menu. */
export interface GridListRowAction {
  label: string;
  onAction: () => void;
}

/** Props for {@link GridList}. @throws Never. */
export interface GridListProps<T extends { id: string; name: string }> {
  /** The list's visible label and accessible name, such as "Theme". */
  label: string;
  items: readonly T[];
  selectedKey: string | null;
  /** Disabled rows cannot be selected or acted on. */
  disabledKeys?: Iterable<string>;
  onSelectionChange: (key: string) => void;
  /** Pressing the selected row can restore its defaults. */
  onReselect?: () => void;
  /** The row's content, including its full accessible name. */
  renderRow: (item: T) => ReactNode;
  /** The row's More menu; no More button when absent or empty. Its label is "More for <name>". */
  rowMenu?: (item: T) => GridListRowAction[];
}

/** Keeps keyboard focus in the row when its focused menu trigger is removed. */
function RowWithMenuFocus({ hasMenu, ...props }: ComponentProps<'div'> & { hasMenu: boolean }) {
  const focused = useRef<{ row: HTMLDivElement; child: Element } | null>(null);
  useLayoutEffect(() => {
    const previous = focused.current;
    if (
      !hasMenu &&
      previous?.row.isConnected &&
      !previous.child.isConnected &&
      document.activeElement === document.body
    ) {
      previous.row.focus();
      focused.current = null;
    }
  }, [hasMenu]);
  return (
    <div
      {...props}
      onFocusCapture={(event) => {
        props.onFocusCapture?.(event);
        focused.current =
          event.target === event.currentTarget
            ? null
            : { row: event.currentTarget, child: event.target };
      }}
      onBlurCapture={(event) => {
        props.onBlurCapture?.(event);
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          focused.current = null;
      }}
    />
  );
}

/** A single-selection list whose rows may each carry a More menu. */
export function GridList<T extends { id: string; name: string }>({
  label,
  items,
  selectedKey,
  disabledKeys,
  onSelectionChange,
  onReselect,
  renderRow,
  rowMenu,
}: GridListProps<T>): JSX.Element {
  const labelId = useId();
  return (
    <div className="grid min-w-0 gap-1">
      <span id={labelId} className="type-label text-ink-2">
        {label}
      </span>
      <AriaGridList
        aria-labelledby={labelId}
        items={items}
        dependencies={[renderRow, rowMenu, selectedKey, onReselect]}
        disabledKeys={disabledKeys}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={selectedKey === null ? [] : [selectedKey]}
        onSelectionChange={(keys) => {
          if (keys === 'all') return;
          const [key] = keys;
          if (key !== undefined) onSelectionChange(String(key));
        }}
        className="grid min-w-0 border-y border-line outline-none"
      >
        {(item) => {
          const actions = rowMenu?.(item) ?? [];
          return (
            <GridListItem
              id={item.id}
              onPress={item.id === selectedKey ? onReselect : undefined}
              render={(props) => (
                <RowWithMenuFocus
                  {...props}
                  hasMenu={actions.length > 0}
                  aria-labelledby={`${labelId}-${item.id}`}
                />
              )}
              textValue={item.name}
              className="option-row min-w-0 border-t border-t-line first:border-t-0 transition-chrome data-selected:bg-panel data-selected:type-body-strong data-selected:text-ink data-focus-visible:focus-ring-inset"
            >
              <span id={`${labelId}-${item.id}`} className="min-w-0 flex-1">
                {renderRow(item)}
              </span>
              {actions.length > 0 && (
                <Menu
                  label={item.name}
                  trigger={
                    <Button variant="ghost" icon="overflow" aria-label={`More for ${item.name}`} />
                  }
                  sections={[
                    {
                      id: 'actions',
                      items: actions.map((action, index) => ({ ...action, id: String(index) })),
                    },
                  ]}
                />
              )}
            </GridListItem>
          );
        }}
      </AriaGridList>
    </div>
  );
}
