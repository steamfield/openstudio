/**
 * Node-safe demo metadata. Only islands listed here hydrate: landing demos on
 * the landing page, walkthroughs on the docs pages whose MDX names them, blog
 * figures on the posts that use them, enforced by tests/build.test.ts. Metadata loaders stay lazy.
 */
import type { DemoCheckpoint } from './player/script';

export type DemoMeta = {
  title: string;
  chapters: readonly { caption: string; checkpoint: DemoCheckpoint }[];
};
export type DemoEntry = {
  id: string;
  kind: 'landing' | 'walkthrough' | 'transcript' | 'blog';
  meta: () => Promise<DemoMeta>;
  island: string;
};

/** Blog figures have no chapters; their metadata is the figure's name. */
const blogMeta = (title: string) => async (): Promise<DemoMeta> => ({ title, chapters: [] });

export const demoEntries: readonly DemoEntry[] = [
  {
    id: 'landing/refine',
    kind: 'landing',
    island: 'RefineDemo',
    meta: async () => (await import('../landing/refine')).meta,
  },
  {
    id: 'landing/annotate',
    kind: 'landing',
    island: 'AnnotateDemo',
    meta: async () => (await import('../landing/annotate')).meta,
  },
  {
    id: 'landing/tables',
    kind: 'landing',
    meta: () => import('../landing/tables').then((module) => module.tablesMeta),
    island: 'TablesDemo',
  },
  {
    id: 'landing/maps',
    kind: 'landing',
    meta: () => import('../components/landing/maps/maps-copy').then((module) => module.mapsMeta),
    island: 'MapsDemo',
  },
  {
    id: 'landing/publish',
    kind: 'landing',
    meta: () => import('../landing/publish').then((module) => module.publishMeta),
    island: 'PublishFrame',
  },
  {
    id: 'landing/themes',
    kind: 'landing',
    meta: () => import('../landing/themes').then((module) => module.themesMeta),
    island: 'ThemesCarousel',
  },
  {
    id: 'landing/agents',
    kind: 'transcript',
    meta: () => import('../landing/agents').then((module) => module.agentsMeta),
    island: 'AgentsDemo',
  },
  {
    id: 'landing/hero',
    kind: 'landing',
    meta: () => import('../landing/desk'),
    island: 'HeroDesk',
  },
  {
    id: 'landing/data',
    kind: 'landing',
    meta: () => import('../landing/data'),
    island: 'DataDemo',
  },
  {
    id: 'docs/get-started/make-your-first-chart',
    kind: 'walkthrough',
    island: 'FirstChart',
    meta: async () => (await import('../docs-demos/get-started/first-chart')).meta,
  },
  {
    id: 'docs/add-data/check-columns',
    kind: 'walkthrough',
    island: 'CheckColumns',
    meta: async () => (await import('../docs-demos/add-data/check-columns/check-columns')).meta,
  },
  {
    id: 'docs/add-data/find-public-data',
    kind: 'walkthrough',
    island: 'FindPublicData',
    meta: async () =>
      (await import('../docs-demos/add-data/find-public-data/find-public-data')).meta,
  },
  {
    id: 'docs/add-data/shape-your-data',
    kind: 'walkthrough',
    island: 'ShapeYourData',
    meta: async () => (await import('../docs-demos/add-data/shape-your-data/shape-your-data')).meta,
  },
  {
    id: 'docs/add-data/paste-a-table',
    kind: 'walkthrough',
    island: 'PasteATable',
    meta: async () => (await import('../docs-demos/add-data/paste-a-table/paste-a-table')).meta,
  },
  {
    id: 'docs/add-data/upload-a-file',
    kind: 'walkthrough',
    island: 'UploadAFile',
    meta: async () => (await import('../docs-demos/add-data/upload-a-file/upload-a-file')).meta,
  },
  {
    id: 'docs/make-the-chart/notes-and-text',
    kind: 'walkthrough',
    island: 'NotesAndText',
    meta: async () =>
      (await import('../docs-demos/make-the-chart/notes-and-text/notes-and-text')).meta,
  },
  {
    id: 'docs/make-the-chart/axes-labels-sorting',
    kind: 'walkthrough',
    island: 'AxesLabelsSorting',
    meta: async () =>
      (await import('../docs-demos/make-the-chart/axes-labels-sorting/axes-labels-sorting')).meta,
  },
  {
    id: 'docs/make-the-chart/tables',
    kind: 'walkthrough',
    island: 'Tables',
    meta: async () => (await import('../docs-demos/make-the-chart/tables/tables-script')).meta,
  },
  {
    id: 'docs/make-the-chart/maps',
    kind: 'walkthrough',
    island: 'MakeAMap',
    meta: async () => (await import('../docs-demos/make-the-chart/maps/maps-script')).meta,
  },
  {
    id: 'docs/make-the-chart/highlight-and-color',
    kind: 'walkthrough',
    island: 'HighlightAndColor',
    meta: async () =>
      (await import('../docs-demos/make-the-chart/highlight-and-color/highlight-and-color')).meta,
  },
  {
    id: 'docs/share/export-an-image',
    kind: 'walkthrough',
    island: 'ExportAnImage',
    meta: async () => (await import('../docs-demos/share/export-an-image/export-an-image')).meta,
  },
  {
    id: 'docs/share/embed-on-your-site',
    kind: 'walkthrough',
    island: 'EmbedOnYourSite',
    meta: async () =>
      (await import('../docs-demos/share/embed-on-your-site/embed-on-your-site')).meta,
  },
  {
    id: 'docs/assistant/ask-the-assistant',
    kind: 'walkthrough',
    island: 'AskTheAssistant',
    meta: async () =>
      (await import('../docs-demos/assistant/ask-the-assistant/ask-the-assistant')).meta,
  },
  {
    id: 'docs/style/use-a-theme',
    kind: 'walkthrough',
    island: 'UseATheme',
    meta: async () => (await import('../docs-demos/style/use-a-theme/use-a-theme')).meta,
  },
  {
    id: 'docs/make-the-chart/choose-a-chart-type',
    kind: 'walkthrough',
    island: 'ChooseAChartType',
    meta: async () =>
      (await import('../docs-demos/make-the-chart/choose-a-chart-type/choose-a-chart-type')).meta,
  },
  {
    id: 'blog/toggle',
    kind: 'blog',
    island: 'ToggleFigure',
    meta: blogMeta('Blog figure: switch between views'),
  },
  {
    id: 'blog/vision',
    kind: 'blog',
    island: 'VisionFigure',
    meta: blogMeta('Blog figure: color vision simulation'),
  },
  {
    id: 'blog/embed-compare',
    kind: 'blog',
    island: 'EmbedCompare',
    meta: blogMeta('Blog figure: fixed-height and resized embeds'),
  },
];

/** Unknown ids are authoring errors, named at the lookup site. */
export function demoEntry(id: string): DemoEntry {
  const entry = demoEntries.find((candidate) => candidate.id === id);
  if (!entry) throw new RangeError(`There is no demo named "${id}".`);
  return entry;
}
