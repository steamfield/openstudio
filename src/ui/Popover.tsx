import type { ReactElement, ReactNode } from 'react';
import { Popover as AriaPopover, Dialog, DialogTrigger } from 'react-aria-components';

/**
 * Popover: React Aria's DialogTrigger, Popover and Dialog, a non-modal panel
 * anchored to its trigger: `canvas` with a `line-strong` edge, `shadow-overlay`
 * and `radius-xs`, no entrance animation. Escape or a press outside closes it
 * and returns focus to the trigger.
 */

/** Props for {@link Popover}. */
export interface PopoverProps {
  /** The panel's accessible name, such as "Bar color". */
  label: string;
  /** The trigger, a {@link Button} with no `onPress`; the popover wires it. */
  trigger: ReactElement;
  /** The panel's content. */
  children: ReactNode;
  /** Whether the panel is open, for a caller that closes it itself; omit to let the trigger manage it. */
  isOpen?: boolean;
  /** Called when the trigger, Escape or a press outside opens or closes the panel. */
  onOpenChange?: (isOpen: boolean) => void;
}

const PANEL_CLASSES = 'max-w-80 rounded-xs border border-line-strong bg-canvas shadow-overlay';
const CONTENT_CLASSES = 'type-body p-3 text-ink outline-none';

/** A panel that opens from a trigger. */
export function Popover({ label, trigger, children, isOpen, onOpenChange }: PopoverProps) {
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
      {trigger}
      <AriaPopover placement="bottom start" className={PANEL_CLASSES}>
        <Dialog aria-label={label} className={CONTENT_CLASSES}>
          {children}
        </Dialog>
      </AriaPopover>
    </DialogTrigger>
  );
}
