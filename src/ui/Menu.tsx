import type { ReactElement } from 'react';

/**
 * Menu: React Aria's MenuTrigger, Popover and Menu. Items sit in sections split
 * by `line` rules; a section may have a small group title. The active item has
 * a `panel` fill and a 2px `accent` leading rule; a danger item's text is
 * `danger`.
 */

/** One action in a {@link Menu}. */
export interface MenuItem {
  /** A stable key, unique within the menu. */
  id: string;
  /** The item's text, a verb or a destination, such as "Duplicate". */
  label: string;
  /** Fires when the item is chosen by click, tap or Enter. The menu then closes. */
  onAction: () => void;
  /** A short muted note at the item's right, such as ".studio.json". */
  meta?: string;
  /** Marks a destructive action, such as "Delete chart". */
  isDanger?: boolean;
}

/** A run of items; consecutive sections are split by a rule. */
export interface MenuSection {
  /** A stable key, unique within the menu. */
  id: string;
  /** A small muted title above the items, such as "Read as". */
  title?: string;
  /** The items, in order. */
  items: readonly MenuItem[];
}

/** Props for {@link Menu}. */
export interface MenuProps {
  /** The menu's accessible name, such as the chart's title. */
  label: string;
  /** The trigger, a {@link Button} with no `onPress`; the menu wires it. */
  trigger: ReactElement;
  /** The sections, in order. */
  sections: readonly MenuSection[];
}

/** A menu of actions opened from a trigger. */
export function Menu(_props: MenuProps) {
  return <span data-stub="Menu" />;
}
