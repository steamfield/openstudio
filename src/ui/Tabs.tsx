import { type ReactNode, useContext } from 'react';
import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  TabListStateContext,
} from 'react-aria-components';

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
export function Tabs<T extends string>({ value, onChange, children }: TabsProps<T>) {
  return (
    <AriaTabs selectedKey={value} onSelectionChange={(key) => onChange(String(key) as T)}>
      {children}
    </AriaTabs>
  );
}

/** Props for {@link TabList}. */
export interface TabListProps {
  /** The tab list's accessible name, such as "Visualize". */
  'aria-label': string;
  /** The {@link Tab}s, in order. */
  children: ReactNode;
}

/** The row of tabs on its ink rule. */
export function TabList({ 'aria-label': ariaLabel, children }: TabListProps) {
  return (
    <AriaTabList aria-label={ariaLabel} className="flex gap-4 border-b border-line-strong px-3">
      {children}
    </AriaTabList>
  );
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

const TAB_CLASSES =
  'type-label -mb-px cursor-pointer border-b-2 border-transparent pt-2 pb-2 text-muted ' +
  'transition-colors duration-fast ease-out pointer-coarse:min-h-control ' +
  'data-hovered:text-ink ' +
  'data-selected:border-accent data-selected:text-ink ' +
  'data-disabled:cursor-not-allowed data-disabled:text-muted ' +
  'data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent';

/** One tab; unselected tabs are `muted`. */
export function Tab({ id, children, isDisabled }: TabProps) {
  return (
    <AriaTab id={id} isDisabled={isDisabled} className={TAB_CLASSES}>
      {children}
    </AriaTab>
  );
}

/** Props for {@link TabPanel}. */
export interface TabPanelProps {
  /** The id of the {@link Tab} that shows this panel. */
  id: string;
  /** The panel's content. */
  children: ReactNode;
}

/**
 * A tab's content, mounted always and hidden unless its tab is selected.
 *
 * React Aria gives only the selected panel its role and name and drops those
 * attributes from the others, which would then vanish from the accessibility
 * tree. An inner wrapper carries the role and the tab's text as the name while
 * the panel is not selected; it is always rendered so the content keeps its state.
 */
export function TabPanel({ id, children }: TabPanelProps) {
  const tabs = useContext(TabListStateContext);
  const isSelected = tabs?.selectedKey === id;
  const tabName = tabs?.collection.getItem(id)?.textValue;
  const unselectedNaming = isSelected ? {} : { role: 'tabpanel', 'aria-label': tabName };

  return (
    <AriaTabPanel
      id={id}
      shouldForceMount
      className="data-inert:hidden data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent"
    >
      <div className="contents" {...unselectedNaming}>
        {children}
      </div>
    </AriaTabPanel>
  );
}
