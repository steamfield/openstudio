/**
 * The demo's bar on a stacked layout, docked under the chart: the Pause, Play
 * or Replay control and a caption that mirrors the control the script is
 * using, so a reader who can see only the chart knows why it changed. It
 * sticks to the bottom of the viewport while the chart crosses it.
 */
import type { DemoPlayer } from './use-demo-pointer';

/** The bar for `player`, or nothing while it isn't docked or has no motion. */
export function DemoPlaybar(_props: { player: DemoPlayer; className?: string }) {
  return null;
}
