import type { ReactNode } from 'react';
import {
  Button as AriaButton,
  Disclosure as AriaDisclosure,
  DisclosurePanel,
} from 'react-aria-components';
import { Icon } from './Icon';

/**
 * Disclosure: a text button with a caret that shows or hides detail below it,
 * in place of the browser's own details element (DESIGN.md, Disclosure).
 */

/** Props for {@link Disclosure}. */
export interface DisclosureProps {
  /** The button's text, such as "Details". */
  label: string;
  /** What the button shows and hides. */
  children: ReactNode;
  /** Controls expansion when the caller also places content outside the panel. */
  isExpanded?: boolean;
  onExpandedChange?(expanded: boolean): void;
}

const TRIGGER_CLASSES =
  'type-label inline-flex h-control self-start cursor-pointer items-center gap-1 text-muted transition-chrome ' +
  'data-hovered:text-ink data-focus-visible:focus-ring';

/** A collapsed section opened by its text button. */
export function Disclosure({ label, children, isExpanded, onExpandedChange }: DisclosureProps) {
  return (
    <AriaDisclosure
      className="flex flex-col gap-1"
      isExpanded={isExpanded}
      onExpandedChange={onExpandedChange}
    >
      {({ isExpanded }) => (
        <>
          <AriaButton slot="trigger" className={TRIGGER_CLASSES}>
            <Icon name={isExpanded ? 'caret-down' : 'caret-right'} />
            {label}
          </AriaButton>
          <DisclosurePanel className="type-data break-words text-ink-2">{children}</DisclosurePanel>
        </>
      )}
    </AriaDisclosure>
  );
}
