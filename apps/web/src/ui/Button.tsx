/** Provides action, link and selected-state buttons with the design system's shared looks. */

import type { AriaAttributes, ReactNode, Ref } from 'react';
import { Button as AriaButton, Link as AriaLink, ToggleButton } from 'react-aria-components';
import { classes } from './classes';
import { Icon, type IconName } from './Icon';

/**
 * Button: React Aria's Button, or its Link when given `href`, in the design
 * system's four looks. Supplying `isSelected` makes an action a toggle.
 * One `primary` per screen.
 */

/**
 * `secondary` (default) is `canvas` with a `line-strong` edge; `primary` is the
 * `accent` fill; `ghost` has no edge until hovered; `text` is a bare muted word
 * such as a code block's "Copy".
 */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'text';

interface ButtonLook {
  /** Focuses this action when it mounts, including inside a dialog. */
  autoFocus?: boolean;
  /** Marks the current change row and gives its text strong weight. */
  'aria-current'?: AriaAttributes['aria-current'];
  /** The look. Defaults to `secondary`. */
  variant?: ButtonVariant;
  /** Lets a ghost word button wrap, keeping a control-height minimum and left alignment. */
  wrap?: boolean;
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
  /** Exposes the button for focus restoration after its controlled surface closes. */
  ref?: Ref<HTMLButtonElement>;
  /** Renders a toggle when supplied, with the selected look and aria-pressed. */
  isSelected?: boolean;
  /** Names the surface controlled by this button. */
  'aria-controls'?: string;
  /** Fires on click, tap, Enter and Space; never while disabled. */
  onPress?: () => void;
  /** `submit` makes this the form's default button, so Enter in a field submits it. */
  type?: 'button' | 'submit';
  /** The id of supplemental text that describes the button's action. */
  'aria-describedby'?: string;
  href?: never;
}

interface LinkAction {
  /** Renders a link that looks like a button, for navigation such as "Open library". */
  href: string;
  /** Opens external key-management pages without leaving the chart. */
  target?: '_blank' | '_self';
  /** Relationship tokens for the link, including opener isolation. */
  rel?: string;
  onPress?: never;
  'aria-describedby'?: never;
}

/**
 * Props for {@link Button}: a word button or an icon button, acting on press or
 * navigating by `href`. Inside a Menu or Popover trigger slot the
 * overlay wires the press itself, so `onPress` is left out there.
 */
export type ButtonProps = ButtonLook & (WordButton | IconOnlyButton) & (PressAction | LinkAction);

const BASE_CLASSES =
  'inline-flex items-center gap-2 no-underline ' +
  'cursor-pointer transition-chrome ' +
  'data-focus-visible:focus-ring ' +
  'data-disabled:cursor-not-allowed';

/** Edge, fill and text color for each variant, including its hover and disabled states. */
const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'rounded-xs border border-accent bg-accent px-3 text-accent-ink ' +
    'data-hovered:border-ink data-hovered:bg-ink ' +
    'data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted',
  secondary:
    'rounded-xs border border-line-strong bg-canvas px-3 text-ink ' +
    'data-hovered:bg-panel ' +
    'data-disabled:border-line data-disabled:bg-panel data-disabled:text-muted',
  ghost:
    'rounded-xs border border-transparent bg-transparent px-3 text-ink-2 ' +
    'data-hovered:bg-panel data-hovered:text-ink ' +
    'data-disabled:bg-transparent data-disabled:text-muted',
  text: 'bg-transparent p-0 text-muted data-hovered:text-ink data-disabled:text-muted',
};

/** Icon buttons are as wide as they are tall, with no side padding. */
const ICON_ONLY_CLASSES = 'w-control px-0';

function buttonClasses(variant: ButtonVariant, isIconOnly: boolean, wrap: boolean): string {
  return classes(
    BASE_CLASSES,
    wrap
      ? 'type-body min-h-control w-full justify-start whitespace-normal py-1 text-left break-words'
      : 'type-label h-control justify-center whitespace-nowrap',
    VARIANT_CLASSES[variant],
    isIconOnly && ICON_ONLY_CLASSES,
  );
}

const SELECTED_CLASSES =
  'data-selected:border-line-strong data-selected:bg-panel data-selected:text-ink ' +
  'data-selected:data-disabled:border-line data-selected:data-disabled:text-muted';

type ActionButtonProps = ButtonLook & (WordButton | IconOnlyButton) & PressAction;

function ActionButton({
  button,
  className,
  children,
}: {
  button: ActionButtonProps;
  className: string;
  children: ReactNode;
}) {
  const shared = {
    ref: button.ref,
    autoFocus: button.autoFocus,
    isDisabled: button.isDisabled,
    'aria-label': button['aria-label'],
    'aria-current': button['aria-current'],
    'aria-describedby': button['aria-describedby'],
    'aria-controls': button['aria-controls'],
    className,
  };
  if (button.isSelected !== undefined) {
    return (
      <ToggleButton
        {...shared}
        isSelected={button.isSelected}
        onChange={() => button.onPress?.()}
        className={classes(className, SELECTED_CLASSES)}
      >
        {children}
      </ToggleButton>
    );
  }
  return (
    <AriaButton {...shared} type={button.type} onPress={button.onPress}>
      {children}
    </AriaButton>
  );
}

/** A control-height action, toggle or link button. @throws Propagates errors thrown by onPress. */
export function Button(props: ButtonProps) {
  const { variant = 'secondary', isDisabled, icon, children } = props;
  const className = classes(
    buttonClasses(
      variant,
      icon !== undefined,
      Boolean(props.wrap && variant === 'ghost' && icon === undefined),
    ),
    'aria-[current=true]:type-body-strong aria-[current=true]:text-ink',
  );
  const content = icon ? <Icon name={icon} /> : children;
  if (props.href !== undefined) {
    return (
      <AriaLink
        autoFocus={props.autoFocus}
        href={props.href}
        target={props.target}
        rel={props.rel}
        aria-current={props['aria-current']}
        isDisabled={isDisabled}
        aria-label={props['aria-label']}
        className={className}
      >
        {content}
      </AriaLink>
    );
  }
  return (
    <ActionButton button={props} className={className}>
      {content}
    </ActionButton>
  );
}
