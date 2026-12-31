/** Accessible action menus with optional read-only account details. */

import { Fragment, type ReactElement, type ReactNode, useId, useState } from 'react';
import {
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  MenuSection as AriaMenuSection,
  Header,
  MenuTrigger,
  Separator,
  Text,
} from 'react-aria-components';
import { classes } from './classes';
import { OverlayPopover } from './Overlay';

/**
 * Menu: React Aria's MenuTrigger, Popover and Menu. Items sit in sections split
 * by `line` rules; a section may have a small group title. The active item has
 * a `panel` fill; a danger item's text is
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
  /** A longer description below the label, instead of the short note. */
  detail?: string;
  /** Marks a destructive action, such as "Delete chart". */
  isDanger?: boolean;
  /** Keeps an unavailable action visible without allowing it to run. */
  isDisabled?: boolean;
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
  /** Read-only content above the items, separated by a line rule. */
  header?: ReactNode;
  /** Supplemental information that can arrive without moving actions. */
  footer?: ReactNode;
  /** The popover's alignment against its trigger. */
  placement?: 'bottom start' | 'bottom end';
  /** The menu's accessible name, such as the chart's title. */
  label: string;
  /** The trigger, a {@link Button} with no `onPress`; the menu wires it. */
  trigger: ReactElement;
  /** The sections, in order. */
  sections: readonly MenuSection[];
}

/** Overlays are `canvas` with a `line-strong` edge. A menu taller than the
 * room React Aria gives it scrolls, so its items never spill over the trigger. */
const POPOVER_CLASSES = 'overflow-y-auto';
const MENU_CLASSES = 'grid min-w-50 py-1 outline-none';
const GROUP_TITLE_CLASSES = 'type-caption px-3 pt-2 pb-0.5 text-muted';
const RULE_CLASSES = 'my-1 border-t border-line';

/**
 * Items are `control` height, so 44px on coarse pointers. The focused item takes
 * the `panel` fill.
 */
const ITEM_CLASSES = 'option-row';
const ITEM_TEXT_CLASSES = 'text-ink-2 data-focused:text-ink';
const DANGER_TEXT_CLASSES = 'text-danger';
const ITEM_META_CLASSES = 'type-data ml-auto pl-4 text-muted';

/** One action row: its label, and a muted meta when it has one. */
function MenuItemRow({ item }: { item: MenuItem }) {
  return (
    <AriaMenuItem
      id={item.id}
      textValue={item.label}
      onAction={item.onAction}
      isDisabled={item.isDisabled}
      className={classes(ITEM_CLASSES, item.isDanger ? DANGER_TEXT_CLASSES : ITEM_TEXT_CLASSES)}
    >
      {item.detail ? (
        <span className="grid max-w-72 gap-0.5 py-1">
          <Text slot="label">{item.label}</Text>
          <Text slot="description" className="type-caption wrap-anywhere text-muted">
            {item.detail}
          </Text>
        </span>
      ) : (
        <Text slot="label">{item.label}</Text>
      )}
      {!item.detail && item.meta && (
        <Text slot="description" className={ITEM_META_CLASSES}>
          {item.meta}
        </Text>
      )}
    </AriaMenuItem>
  );
}

/** One section: an optional group title over its items. */
function MenuSectionGroup({ section }: { section: MenuSection }) {
  return (
    <AriaMenuSection id={section.id}>
      {section.title && <Header className={GROUP_TITLE_CLASSES}>{section.title}</Header>}
      {section.items.map((item) => (
        <MenuItemRow key={item.id} item={item} />
      ))}
    </AriaMenuSection>
  );
}

/** A menu of actions opened from a trigger. */
export function Menu({
  label,
  trigger,
  sections,
  header,
  footer,
  placement = 'bottom start',
}: MenuProps) {
  const labelId = useId();
  // Reopening during the fade must mount fresh content, including the account usage read.
  const [opening, setOpening] = useState(0);
  // MenuTrigger labels the menu by its trigger; a hidden label of its own wins
  // over that, because an `aria-label` alone loses to `aria-labelledby`.
  return (
    <MenuTrigger
      onOpenChange={(open) => {
        if (open) setOpening((n) => n + 1);
      }}
    >
      {trigger}
      <OverlayPopover key={opening} placement={placement} className={POPOVER_CLASSES}>
        <span id={labelId} hidden>
          {label}
        </span>
        {header && <div className="border-b border-line px-3 py-2">{header}</div>}
        <AriaMenu aria-labelledby={labelId} className={MENU_CLASSES}>
          {sections.map((section, index) => (
            <Fragment key={section.id}>
              {index > 0 && <Separator className={RULE_CLASSES} />}
              <MenuSectionGroup section={section} />
            </Fragment>
          ))}
        </AriaMenu>
        {footer}
      </OverlayPopover>
    </MenuTrigger>
  );
}
