/**
 * The landing demos' shared pointer player. A section writes its script with
 * the step builders, hands it to `useDemoPointer` with its handlers, and
 * renders `<DemoPointer>` and `<DemoControl>`. `resolveTarget` is there for a
 * section's test that its targets resolve (with `scriptTargets` from
 * `src/test/script-targets.ts`).
 *
 * A docked island puts `<DemoPlaybar player={player} />` last in the stage's
 * block and shows its panel's `<DemoControl>` only while `!player.docked`.
 * The stage mounts with the root and stays for the island's life, since the
 * player reads `stageRef` once at startup. A change to `docked` restarts the
 * player like motion or the pointer type; `docked: null` holds it until layout
 * is known.
 */
export type { DemoCaption } from './caption';
export type { DemoHandlers, DemoStatus } from './controller';
/** Watches reader takeover using the player's input rules. */
export { watchReaderInput } from './controller';
export { DemoControl } from './DemoControl';
export { DemoPlaybar } from './DemoPlaybar';
export { DemoPointer } from './DemoPointer';
export { DemoTargetError, resolveTarget } from './resolve-target';
export {
  type DemoDragging,
  DemoSettleError,
  type DemoTyping,
  INERT_SELECTOR,
  PRESSED_ATTRIBUTE,
} from './run-script';
export {
  click,
  compileScript,
  DEFAULT_TIMING,
  type DemoOffset,
  type DemoStep,
  type DemoTarget,
  type DemoTimeline,
  type DemoTiming,
  describeTarget,
  drag,
  move,
  type StepOptions,
  settle,
  type TimedStep,
  type,
  wait,
} from './script';
export { whenEntranceEnded } from './stage';
export {
  COARSE_POINTER_QUERY,
  type DemoDock,
  type DemoPlayer,
  type DemoPointerOptions,
  useDemoPointer,
} from './use-demo-pointer';
