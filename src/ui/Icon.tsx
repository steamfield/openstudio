/**
 * Icon: a Phosphor regular icon at `icon` size, inlined as SVG so it takes the
 * text color. DESIGN.md allows only the names in {@link IconName}.
 */

/**
 * Every icon the chrome may use: the select caret and section caret, undo and
 * redo, close, the overflow menu, the notice warning mark, a selected check,
 * and the three column types (text, number, date).
 */
export type IconName =
  | 'caret-down'
  | 'caret-right'
  | 'undo'
  | 'redo'
  | 'close'
  | 'overflow'
  | 'warning'
  | 'check'
  | 'text-t'
  | 'hash'
  | 'calendar-blank';

/** Props for {@link Icon}. */
export interface IconProps {
  /** Which icon to draw. */
  name: IconName;
}

/**
 * A decorative 16px icon (`aria-hidden`). The control it sits in carries the
 * accessible name; an icon never names anything by itself.
 */
export function Icon({ name }: IconProps) {
  return <svg data-stub="Icon" data-icon={name} aria-hidden="true" viewBox="0 0 256 256" />;
}
