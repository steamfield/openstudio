import { type JSX, useContext, useState } from 'react';
import { OverlayTriggerStateContext, Popover, type PopoverProps } from 'react-aria-components';
import { classes } from './classes';

/** Keep a departing surface visible only for the fade. Its controls are already closed. */
export function renderOverlay(
  props: JSX.IntrinsicElements['div'],
  { isExiting }: { isExiting: boolean },
) {
  return isExiting ? <div {...props} inert aria-hidden="true" /> : <div {...props} />;
}

/**
 * Reopening mid-exit needs fresh content and a new focus scope.
 * Keep the key stable on close so React Aria can finish the exit.
 */
export function useOpeningKey(open: boolean | undefined): number {
  const [cycle, setCycle] = useState({ open, key: 0 });
  if (open !== cycle.open) setCycle({ open, key: cycle.key + (open ? 1 : 0) });
  return cycle.key;
}

/** The anchored frame shared by pickers, menus and popover dialogs. */
export function OverlayPopover({
  className,
  ...props
}: Omit<PopoverProps, 'className' | 'render'> & { className?: string }) {
  const trigger = useContext(OverlayTriggerStateContext);
  const open = props.isOpen ?? trigger?.isOpen;
  const key = useOpeningKey(open);
  return (
    <Popover
      key={key}
      {...props}
      className={classes('overlay-frame', className)}
      render={renderOverlay}
    />
  );
}
