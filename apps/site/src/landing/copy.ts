/**
 * The landing page's words: the hero, every section heading in page order, and the
 * run section's tabs. Sections read their heading from here, so the page's outline
 * is one list; tests/build/build-site-pages.test.ts checks the built page against it.
 */

import { site } from '../config';

/** The editor's address as a reader would type it: studio.steamfield.io/app. */
const editorHost = new URL(site.editorUrl, site.url).href
  .replace(/^https?:\/\//, '')
  .replace(/\/$/, '');

/** Section ids in page order; each is also the section's anchor. */
export const LANDING_SECTION_IDS = [
  'data',
  'refine',
  'annotate',
  'tables',
  'maps',
  'agents',
  'themes',
  'publish',
  'run',
  'start',
] as const;

export type LandingSectionId = (typeof LANDING_SECTION_IDS)[number];

/** A sentence with inline links, in reading order. */
export type LinkedCopyPart = string | { text: string; href: string };

/** One way to run OpenStudio, as a tab in the run section. */
export type RunOption = {
  id: string;
  label: string;
  /** A link to open (the hosted editor) or a command to copy. */
  action: { kind: 'link'; href: string; text: string } | { kind: 'command'; command: string };
  note: string;
};

export const landingCopy = {
  headline: 'A chart editor for newsrooms',
  lede: 'Turn your spreadsheet into a chart, table or map ready for publication.',
  access: 'OpenStudio is free and open source. No sign-up.',
  disclosure: [
    'Imported files stay in your browser. The assistant sends ',
    { text: 'chart settings and column summaries', href: '/docs/assistant/what-is-sent-where/' },
    ' to your AI provider.',
  ] satisfies LinkedCopyPart[],
  headings: {
    data: 'Paste a table, or search public data',
    refine: 'Click any part of the chart to change it',
    annotate: 'Highlight a series and add notes',
    tables: 'Let readers search and sort a table',
    maps: 'Turn a column of place names into a map',
    agents: 'Edit with the assistant or your own agent',
    themes: 'Set your house style in a theme',
    publish: 'Check it at phone width, then export',
    run: 'Where to run OpenStudio',
    start: 'Make your next chart in OpenStudio',
  } satisfies Record<LandingSectionId, string>,
  runLede:
    'Use the editor here or serve the same files on your own site. Either way, your charts are saved in your browser.',
  runDeveloper: [
    'Rendering charts from your own code? ',
    { text: 'OpenChart', href: site.openchartUrl },
    ' is the library OpenStudio draws with.',
  ] satisfies LinkedCopyPart[],
  /**
   * Local mode and Docker join these once their npm package and image are published
   * (plans/deliver-landing-site.md, Decision 2).
   */
  run: [
    {
      id: 'browser',
      label: 'In the browser',
      action: { kind: 'link', href: site.editorUrl, text: editorHost },
      note: 'Choose Back up all to download a ZIP of your charts.',
    },
    {
      id: 'host',
      label: 'On your host',
      action: {
        kind: 'command',
        command: `git clone ${site.repo} && cd openstudio && bun install --frozen-lockfile && bun run build`,
      },
      note: 'Then serve apps/web/dist from any static host. Each person’s charts are saved in their own browser.',
    },
  ] satisfies RunOption[],
  startLede:
    'Choose New chart and paste a few rows from your spreadsheet. Or follow the bike-share guide to export a PNG.',
};
