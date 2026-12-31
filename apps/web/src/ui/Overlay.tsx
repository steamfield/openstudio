import type { JSX } from 'react';
import { Popover, type PopoverProps } from 'react-aria-components';
import { classes } from './classes';

/** Keep a departing surface visible only for the fade. Its controls are already closed. */
export function renderOverlay(
  props: JSX.IntrinsicElements['div'],
  { isExiting }: { isExiting: boolean },
) {
  return isExiting ? <div {...props} inert aria-hidden="true" /> : <div {...props} />;
}

/** The anchored frame shared by pickers, menus and popover dialogs. */
export function OverlayPopover({
  className,
  ...props
}: Omit<PopoverProps, 'className' | 'render'> & { className?: string }) {
  return (
    <Popover {...props} className={classes('overlay-frame', className)} render={renderOverlay} />
  );
}
