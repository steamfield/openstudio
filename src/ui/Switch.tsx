/**
 * Switch: React Aria's Switch, a square track filled with `ink` when on, beside
 * its label. The whole label row is the press target, `h-control` tall. Use it
 * for a setting that takes effect at once, such as "Show value labels".
 */

/** Props for {@link Switch}. */
export interface SwitchProps {
  /** The visible label and accessible name. */
  label: string;
  /** Whether it is on. */
  value: boolean;
  /** Called with the new state. */
  onChange: (value: boolean) => void;
  /** Disables the switch. */
  isDisabled?: boolean;
}

/** A switch with its label. */
export function Switch(_props: SwitchProps) {
  return <span data-stub="Switch" />;
}
