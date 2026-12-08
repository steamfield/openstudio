/** Imitates apps/web/src/ui/Tabs.tsx. */
/**
 * A landing island's tablist, as the ARIA tabs pattern has it with automatic
 * activation: one button per tab, the selected one in the tab order, the arrow
 * keys, Home and End moving the selection and focus (`tabForKey`). The island
 * owns which tab is selected and renders the panels, tied to their tabs
 * through the ids from `useTabIds`. The hero desk and the data demo use it.
 */
import type { KeyboardEvent } from 'react';
import { useId } from 'react';
import { tabForKey } from './tab-keys';
import './editor-look.css';

/** The ids that tie each tab to its panel, unique per island on the page. */
export type TabIds<T extends string> = { tab: (id: T) => string; panel: (id: T) => string };

/** Ids for one tablist and its panels. */
export function useTabIds<T extends string>(): TabIds<T> {
  const ids = useId();
  return { tab: (id) => `${ids}-tab-${id}`, panel: (id) => `${ids}-panel-${id}` };
}

/** One tab: its id and its visible name. */
export type TabEntry<T extends string> = { id: T; name: string };

export type TabsProps<T extends string> = {
  tabs: readonly TabEntry<T>[];
  selected: T;
  onSelect: (id: T) => void;
  /** The tablist's accessible name. */
  label: string;
  ids: TabIds<T>;
  className: string;
  tabClassName: string;
  /** Makes the tablist a `[data-motion-part]` row of its section's entrance. */
  motionPart?: boolean;
  compact?: boolean;
  /** Tabs shown for context whose controls belong in the editor. Defaults to all tabs live. */
  inertTabs?: readonly T[];
};

/** The tablist. */
export function Tabs<T extends string>({
  tabs,
  selected,
  onSelect,
  label,
  ids,
  className,
  tabClassName,
  motionPart = false,
  compact = false,
  inertTabs = [],
}: TabsProps<T>) {
  const moveTab = (event: KeyboardEvent) => {
    const next = tabForKey(
      tabs.filter((entry) => !inertTabs.includes(entry.id)).map((entry) => entry.id),
      selected,
      event.key,
    );
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    document.getElementById(ids.tab(next))?.focus();
  };
  return (
    <div
      className={compact ? `${className} flex-nowrap gap-4` : className}
      role="tablist"
      aria-label={label}
      data-motion-part={motionPart || undefined}
      onKeyDown={moveTab}
    >
      {tabs.map((entry) => (
        <button
          key={entry.id}
          id={ids.tab(entry.id)}
          type="button"
          role="tab"
          className={compact ? `${tabClassName} text-xs leading-4 whitespace-nowrap` : tabClassName}
          aria-selected={entry.id === selected}
          aria-disabled={inertTabs.includes(entry.id) || undefined}
          title={inertTabs.includes(entry.id) ? 'Try this in the editor.' : undefined}
          aria-controls={ids.panel(entry.id)}
          tabIndex={entry.id === selected ? 0 : -1}
          onClick={() => {
            if (!inertTabs.includes(entry.id)) onSelect(entry.id);
          }}
        >
          {entry.name}
        </button>
      ))}
    </div>
  );
}
