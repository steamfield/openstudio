import type { ReactNode } from 'react';

/**
 * Tabs: React Aria's Tabs as text on an ink rule, the current tab marked by a
 * 2px `accent` rule. Compose `Tabs > TabList > Tab` with one `TabPanel` per tab.
 * Every panel stays mounted; only the selected one is visible, so a panel keeps
 * its state when the author switches away.
 */

/** Props for {@link Tabs}. */
export interface TabsProps<T extends string> {
  /** The selected tab's id. Controlled, so the route can drive it. */
  value: T;
  /** Called with the id of the tab the author chose. */
  onChange: (value: T) => void;
  /** A {@link TabList} followed by the {@link TabPanel}s. */
  children: ReactNode;
}

/** The tab set that owns the selection. */
export function Tabs<T extends string>(_props: TabsProps<T>) {
  return <span data-stub="Tabs" />;
}

/** Props for {@link TabList}. */
export interface TabListProps {
  /** The tab list's accessible name, such as "Visualize". */
  'aria-label': string;
  /** The {@link Tab}s, in order. */
  children: ReactNode;
}

/** The row of tabs on its ink rule. */
export function TabList(_props: TabListProps) {
  return <span data-stub="TabList" />;
}

/** Props for {@link Tab}. */
export interface TabProps {
  /** Matches a {@link TabPanel}'s `id` and is the value `Tabs` reports. */
  id: string;
  /** The tab's visible text and accessible name. */
  children: string;
  /** Shows the tab but stops it being chosen. */
  isDisabled?: boolean;
}

/** One tab; unselected tabs are `muted`. */
export function Tab(_props: TabProps) {
  return <span data-stub="Tab" />;
}

/** Props for {@link TabPanel}. */
export interface TabPanelProps {
  /** The id of the {@link Tab} that shows this panel. */
  id: string;
  /** The panel's content. */
  children: ReactNode;
}

/** A tab's content, mounted always and hidden unless its tab is selected. */
export function TabPanel(_props: TabPanelProps) {
  return <span data-stub="TabPanel" />;
}
