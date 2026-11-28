import type { ReactNode } from 'react';
import type { IconName } from './Icon';

/**
 * Button: React Aria's Button, or its Link when given `href`, in the design
 * system's four looks. One `primary` per screen.
 */

/**
 * `secondary` (default) is `canvas` with a `line-strong` edge; `primary` is the
 * `accent` fill; `ghost` has no edge until hovered; `text` is a bare muted word
 * such as a code block's "Copy".
 */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'text';

interface ButtonLook {
  /** The look. Defaults to `secondary`. */
  variant?: ButtonVariant;
  /** Disables the button: `muted` on `panel` with a `line` edge, and no press. */
  isDisabled?: boolean;
}

interface WordButton {
  /** The visible label, a verb that says what happens. */
  children: ReactNode;
  icon?: never;
  /**
   * Overrides the name read out when the visible text alone is ambiguous, as the
   * document menu trigger "Unemployment rate, document menu".
   */
  'aria-label'?: string;
}

interface IconOnlyButton {
  children?: never;
  /** Draws a square icon button holding only this icon. */
  icon: IconName;
  /** Required for an icon button: its only accessible name. */
  'aria-label': string;
}

interface PressAction {
  /** Fires on click, tap, Enter and Space; never while disabled. */
  onPress?: () => void;
  href?: never;
}

interface LinkAction {
  /** Renders a link that looks like a button, for navigation such as "Open library". */
  href: string;
  onPress?: never;
}

/**
 * Props for {@link Button}: a word button or an icon button, acting on press or
 * navigating by `href`. Inside a Menu or Popover trigger slot the
 * overlay wires the press itself, so `onPress` is left out there.
 */
export type ButtonProps = ButtonLook & (WordButton | IconOnlyButton) & (PressAction | LinkAction);

/** A control-height button. */
export function Button(_props: ButtonProps) {
  return <span data-stub="Button" />;
}
