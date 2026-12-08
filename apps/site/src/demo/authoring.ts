/** Pure metadata authoring entry point: no React, renderer, motion or stylesheet imports. */
export {
  chapter,
  click,
  type DemoChapter,
  type DemoCheckpoint,
  type DemoFile,
  type DemoOffset,
  type DemoScript,
  type DemoStep,
  type DemoTarget,
  type DemoTimeline,
  type DemoTiming,
  drag,
  dropFile,
  hover,
  move,
  paste,
  type StepOptions,
  scrollWithin,
  settle,
  type,
  wait,
} from './player/script';
export type { ChartHeights, ChartSizes, StillId, StillSize } from './react/demo-stills';
export type { DemoEntry, DemoMeta } from './registry';
