/**
 * What the root Playwright suite may read from the site: the docs walkthroughs'
 * pure scripts and registry metadata, for the drift check
 * (e2e/docs-demo-labels.spec.ts). Nothing here imports React, GSAP or Astro.
 */
import * as assistantDemo from '../docs-demos/assistant/ask-the-assistant/ask-the-assistant';

export type { DemoChapter, DemoStep, DemoTarget } from '../demo/authoring';
export { chapter, click } from '../demo/authoring';
export { demoEntries } from '../demo/registry';
export {
  CHECK_COLUMNS_ID,
  CHECK_COLUMNS_SCRIPT,
} from '../docs-demos/add-data/check-columns/check-columns';
export {
  FIND_PUBLIC_DATA_ID,
  FIND_PUBLIC_DATA_SCRIPT,
} from '../docs-demos/add-data/find-public-data/find-public-data';
export {
  DATASET,
  PROPOSAL,
  QUERY,
  RECORDING,
  REQUEST,
  RESULT,
} from '../docs-demos/add-data/find-public-data/fixture';
export {
  PASTE_TABLE_ID,
  PASTE_TABLE_SCRIPT,
  PASTE_TABLE_TSV,
} from '../docs-demos/add-data/paste-a-table/paste-a-table';
export { SHAPE_ID, SHAPE_SCRIPT } from '../docs-demos/add-data/shape-your-data/shape-your-data';
export {
  UPLOAD_FILE_ID,
  UPLOAD_FILE_SCRIPT,
} from '../docs-demos/add-data/upload-a-file/upload-a-file';
export {
  FIRST_CHART_ID,
  FIRST_CHART_SCRIPT,
  FIRST_CHART_TSV,
} from '../docs-demos/get-started/first-chart';
export {
  AXES_ID,
  AXES_SCRIPT,
} from '../docs-demos/make-the-chart/axes-labels-sorting/axes-labels-sorting';
export {
  HIGHLIGHT_ID,
  HIGHLIGHT_SCRIPT,
} from '../docs-demos/make-the-chart/highlight-and-color/highlight-and-color';
export { MAPS_ID, MAPS_SCRIPT } from '../docs-demos/make-the-chart/maps/maps-script';
export { NOTES_ID, NOTES_SCRIPT } from '../docs-demos/make-the-chart/notes-and-text/notes-and-text';
export { TABLES_ID, TABLES_SCRIPT } from '../docs-demos/make-the-chart/tables/tables-script';

export {
  ID as EMBED_ID,
  SCRIPT as EMBED_SCRIPT,
} from '../docs-demos/share/embed-on-your-site/embed-on-your-site';
export {
  ID as EXPORT_ID,
  SCRIPT as EXPORT_SCRIPT,
} from '../docs-demos/share/export-an-image/export-an-image';

// W15's scripts for the root drift check.
export const { ASK_ID, ASK_SCRIPT } = assistantDemo;

export {
  CHOOSE_TYPE_ID,
  CHOOSE_TYPE_SCRIPT,
} from '../docs-demos/make-the-chart/choose-a-chart-type/choose-a-chart-type';
export { THEME_ID, THEME_SCRIPT } from '../docs-demos/style/use-a-theme/use-a-theme';
