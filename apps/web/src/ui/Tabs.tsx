import { type ReactNode, useContext } from 'react';
import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  TabListStateContext,
} from 'react-aria-components';
import { classes } from './classes';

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
  /**
   * Fill the flex parent as a column so the tab row stays fixed and each
   * {@link TabPanel} marked `fill` scrolls its own body. The parent must be a
   * flex container with a bounded height.
   */
  fill?: boolean;
}

/** The tab set that owns the selection. */
export function Tabs<T extends string>({ value, onChange, children, fill = false }: TabsProps<T>) {
  return (
    <AriaTabs
      selectedKey={value}
      onSelectionChange={(key) => onChange(String(key) as T)}
      className={fill ? 'flex min-h-0 flex-1 flex-col' : undefined}
    >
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
  'transition-chrome pointer-coarse:min-h-control ' +
  'data-hovered:text-ink ' +
  'data-selected:border-accent data-selected:text-ink ' +
  'data-disabled:cursor-not-allowed data-disabled:text-muted ' +
  'data-focus-visible:focus-ring';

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
  /**
   * Scroll this panel's body when it overflows, so the {@link Tabs} `fill`
   * column keeps the tab row above it in place.
   */
  fill?: boolean;
}

/**
 * A tab's content, mounted always and hidden unless its tab is selected.
 *
 * React Aria gives only the selected panel its role and name and drops those
 * attributes from the others, which would then vanish from the accessibility
 * tree. An inner wrapper carries the role and the tab's text as the name while
 * the panel is not selected; it is always rendered so the content keeps its state.
 */
export function TabPanel({ id, children, fill = false }: TabPanelProps) {
  const tabs = useContext(TabListStateContext);
  const isSelected = tabs?.selectedKey === id;
  const tabName = tabs?.collection.getItem(id)?.textValue;
  const unselectedNaming = isSelected ? {} : { role: 'tabpanel', 'aria-label': tabName };

  return (
    <AriaTabPanel
      id={id}
      shouldForceMount
      className={classes(
        'data-inert:hidden data-focus-visible:focus-ring',
        fill && 'min-h-0 flex-1 overflow-auto',
      )}
    >
      <div className="contents" {...unselectedNaming}>
        {children}
      </div>
    </AriaTabPanel>
  );
}
