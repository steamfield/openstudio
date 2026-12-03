/** A placeholder for content with a known shape, paired with a live Working status. */

import { classes } from './classes';

/** Props for {@link Skeleton}. */
export interface SkeletonProps {
  className?: string;
}

/** A square panel block, hidden from assistive technology. */
export function Skeleton({ className }: SkeletonProps) {
  return <div aria-hidden="true" className={classes('bg-panel placeholder-pulse', className)} />;
}
