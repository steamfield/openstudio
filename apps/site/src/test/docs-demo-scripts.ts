/**
 * What the root Playwright suite may read from the site: the docs walkthroughs'
 * pure scripts and registry metadata, for the drift check
 * (e2e/docs-demo-labels.spec.ts). Nothing here imports React, GSAP or Astro.
 */
export type { DemoChapter, DemoStep, DemoTarget } from '../demo/authoring';
export { chapter, click } from '../demo/authoring';
export { demoEntries } from '../demo/registry';
export {
  FIRST_CHART_ID,
  FIRST_CHART_SCRIPT,
  FIRST_CHART_TSV,
} from '../docs-demos/get-started/first-chart';
