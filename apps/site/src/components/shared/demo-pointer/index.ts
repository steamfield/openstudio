/**
 * The landing demos' shared pointer player. A section writes its script with
 * the step builders, hands it to `useDemoPointer` with its handlers, and
 * renders `<DemoPointer>` and `<DemoControl>`. `resolveTarget` and
 * `scriptTargets` are there for a section's test that its targets resolve.
 */
export type { DemoHandlers, DemoStatus } from './controller';
export { DemoControl } from './DemoControl';
export { DemoPointer } from './DemoPointer';
export { DemoTargetError, queryAllTargets, resolveTarget } from './resolve-target';
export { type DemoTyping, INERT_SELECTOR, PRESSED_ATTRIBUTE } from './run-script';
export {
  click,
  compileScript,
  DEFAULT_TIMING,
  type DemoStep,
  type DemoTarget,
  type DemoTimeline,
  type DemoTiming,
  describeTarget,
  move,
  scriptTargets,
  settle,
  type TimedStep,
  type,
  wait,
} from './script';
export { whenEntranceEnded } from './stage';
export {
  COARSE_POINTER_QUERY,
  type DemoPlayer,
  type DemoPointerOptions,
  useDemoPointer,
} from './use-demo-pointer';
