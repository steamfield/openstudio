import type { ReactNode } from 'react';

/**
 * Dialog: React Aria's Modal and Dialog, a popover frame centered over a flat
 * translucent `ink` backdrop. The head holds the title in
 * `type-headline-small` and a close icon button named "Close <title>"; the
 * actions sit on a `line` rule at the foot. Focus moves inside and is trapped;
 * Escape, the close button or a press on the backdrop close it, and focus
 * returns to the element that had it before opening.
 */

/** Props for {@link Dialog}. */
export interface DialogProps {
  /** The heading and the dialog's accessible name, such as "Start with your data". */
  title: string;
  /** Whether the dialog is open. Controlled, so any code can open it. */
  isOpen: boolean;
  /** Called with false when the author dismisses it. */
  onOpenChange: (isOpen: boolean) => void;
  /** The dialog body, in `type-body-large`. */
  children: ReactNode;
  /** The foot's buttons, the primary last. */
  actions?: ReactNode;
}

/** A modal dialog. */
export function Dialog(_props: DialogProps) {
  return <span data-stub="Dialog" />;
}
