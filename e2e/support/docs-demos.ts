import { NOTES_ID, NOTES_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { AXES_ID, AXES_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { TABLES_ID, TABLES_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { MAPS_ID, MAPS_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { seedMapsChapter } from './docs-demo-maps';
import { EMBED_ID, EMBED_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { EXPORT_ID, EXPORT_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { ASK_ID, ASK_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { THEME_ID, THEME_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { CHOOSE_TYPE_ID, CHOOSE_TYPE_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { UPLOAD_FILE_ID, UPLOAD_FILE_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { performUploadFile, seedUploadFile } from './docs-demo-upload-a-file';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  type DemoChapter,
  type DemoStep,
  type DemoTarget,
  demoEntries,
  HIGHLIGHT_ID,
  HIGHLIGHT_SCRIPT,
  FIRST_CHART_ID,
  FIRST_CHART_SCRIPT,
  FIRST_CHART_TSV,
} from '../../apps/site/src/test/docs-demo-scripts';
import { CHECK_COLUMNS_ID, CHECK_COLUMNS_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { performCheckColumns } from './docs-demo-check-columns';
import {
  FIND_PUBLIC_DATA_ID,
  FIND_PUBLIC_DATA_SCRIPT,
} from '../../apps/site/src/test/docs-demo-scripts';
import { performFindPublicData, seedFindPublicData } from './docs-demo-find-public-data';
import { SHAPE_ID, SHAPE_SCRIPT } from '../../apps/site/src/test/docs-demo-scripts';
import { seedShapeChapter } from './docs-demo-shape-your-data';
import {
  PASTE_TABLE_ID,
  PASTE_TABLE_SCRIPT,
  PASTE_TABLE_TSV,
  PASTE_TABLE_START_MODULE,
  seedPasteTable,
} from './docs-demo-paste-a-table';
import { seedLegacyDraft } from './fixtures';
import { libraryChart, openLibrary } from './library';
import { openEditor } from './shell';

/**
 * Support for the docs demo drift check (D6): what a walkthrough's script
 * targets, the editor state each chapter starts in, and how to look the
 * targets up in the built editor. The spec in docs-demo-labels.spec.ts runs it.
 */

/** A walkthrough's script and how to build the editor state its checkpoints name. */
export type DriftDemo = {
  id: string;
  script: readonly DemoChapter[];
  /** What a checkpoint's `paste` value stands for. */
  pasted: Readonly<Record<string, string>>;
  /**
   * The module, relative to apps/site/src and without extension, whose `start()` returns the
   * walkthrough's start project. A checkpoint's calls run from it to make the seeded chart.
   */
  startModule?: string;
  /**
   * Opens the editor in the state `chapter` starts in, for a walkthrough the default seeding can't
   * reach (a file upload, a dialog left open). Replaces the default seeding when present.
   */
  seed?: (page: Page, chapter: DemoChapter) => Promise<void>;
  /**
   * Does what the script does at `step` when the default can't (a file drop, a hover). Returns
   * false to leave the step to the default.
   */
  perform?: (page: Page, step: DemoStep, locator: Locator) => Promise<boolean>;
};

/** The chart id the editor gives a migrated draft, which is how a seeded project opens. */
const SEEDED_CHART = 'legacy-draft';
const SITE_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../apps/site/src');

/** Walkthroughs that have a script the drift check can read; add one per registered walkthrough. */
export const DRIFT_DEMOS: readonly DriftDemo[] = [
  {
    id: FIRST_CHART_ID,
    script: FIRST_CHART_SCRIPT,
    pasted: { sample: FIRST_CHART_TSV },
    startModule: 'docs-demos/get-started/first-chart-project',
  },
  {
    id: CHECK_COLUMNS_ID,
    script: CHECK_COLUMNS_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/add-data/check-columns/check-columns-project',
    perform: performCheckColumns,
  },
  {
    id: FIND_PUBLIC_DATA_ID,
    script: FIND_PUBLIC_DATA_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/add-data/find-public-data/find-public-data-project',
    seed: seedFindPublicData,
    perform: performFindPublicData,
  },
  {
    id: SHAPE_ID,
    script: SHAPE_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/add-data/shape-your-data/shape-your-data-project',
    seed: seedShapeChapter,
  },
  {
    id: PASTE_TABLE_ID,
    script: PASTE_TABLE_SCRIPT,
    pasted: { sample: PASTE_TABLE_TSV },
    startModule: PASTE_TABLE_START_MODULE,
    seed: seedPasteTable,
  },
  {
    id: UPLOAD_FILE_ID,
    script: UPLOAD_FILE_SCRIPT,
    pasted: {},
    seed: seedUploadFile,
    perform: performUploadFile,
  },
  {
    id: NOTES_ID,
    script: NOTES_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/make-the-chart/notes-and-text/notes-and-text-project',
    seed: async (page, chapter) => {
      await seedChapter(page, {
        id: NOTES_ID, script: NOTES_SCRIPT, pasted: {},
        startModule: 'docs-demos/make-the-chart/notes-and-text/notes-and-text-project',
      }, chapter);
      if (chapter.checkpoint.calls.some(call => call.name === 'canvas.edit')) {
        await page.getByRole('grid', { name: 'Annotations', exact: true }).getByRole('row').first().click();
      }
    },
  },
  {
    id: AXES_ID,
    script: AXES_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/make-the-chart/axes-labels-sorting/axes-labels-sorting-project',
    seed: async (page, chapter) => {
      await seedChapter(page, {
        id: AXES_ID, script: AXES_SCRIPT, pasted: {},
        startModule: 'docs-demos/make-the-chart/axes-labels-sorting/axes-labels-sorting-project',
      }, chapter);
      const sections = { x: 'Horizontal axis', y: 'Vertical axis', labels: 'Labels', sorting: 'Sorting', colors: 'Colors', bars: 'Bars' };
      for (const [key, title] of Object.entries(sections)) {
        const button = page.getByRole('button', { name: new RegExp(`^${title}`) });
        const open = await button.getAttribute('aria-expanded') === 'true';
        if (open !== (chapter.checkpoint.ui?.section === key)) await button.click();
      }
    },
  },
  {
    id: TABLES_ID,
    script: TABLES_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/make-the-chart/tables/tables-project',
    seed: async (page, chapter) => {
      const demo = DRIFT_DEMOS.find((entry) => entry.id === TABLES_ID);
      if (!demo) throw new Error('W11 has no drift source.');
      await seedChapter(page, { ...demo, seed: undefined }, chapter);
      if (chapter.checkpoint.ui?.column) {
        await page.getByRole('region', { name: 'Chart preview' }).getByRole('button', { name: chapter.checkpoint.ui.column, exact: true }).click();
      }
      if (chapter.checkpoint.ui?.reading === 'closed') {
        await page.getByRole('button', { name: /^Table columns & reading/ }).click();
      }
    },
  },
  {
    id: MAPS_ID,
    script: MAPS_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/make-the-chart/maps/maps-project',
    seed: seedMapsChapter,
    perform: async (page, step, locator) => {
      if (step.kind !== 'scrollWithin') return false;
      // The editor's Refine tabpanel scrolls in the inspector's pane, not in itself.
      await expect(targetLocator(page, step.container)).toBeVisible();
      await locator.scrollIntoViewIfNeeded();
      return true;
    },
  },
  {
    id: HIGHLIGHT_ID,
    script: HIGHLIGHT_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/make-the-chart/highlight-and-color/highlight-and-color-project',
    seed: async (page, chapter) => {
      await seedChapter(page, {
        id: HIGHLIGHT_ID,
        script: HIGHLIGHT_SCRIPT,
        pasted: {},
        startModule: 'docs-demos/make-the-chart/highlight-and-color/highlight-and-color-project',
      }, chapter);
      // Chapter 1 starts on Chart type; Colors exists only once Refine is open.
      if (chapter.checkpoint.ui?.tab !== 'refine') return;
      // Keep Colors in the capture rather than below the expanded axis controls.
      await page.getByRole('button', { name: /^Colors/ }).evaluate((element) =>
        element.scrollIntoView({ block: 'start' }),
      );
    },
  },
  {
    id: EXPORT_ID, script: EXPORT_SCRIPT, pasted: {},
    startModule: 'docs-demos/share/export-an-image/export-an-image-project',
    seed: async (page, chapter) => {
      await seedChapter(page, {
        id: EXPORT_ID, script: EXPORT_SCRIPT, pasted: {},
        startModule: 'docs-demos/share/export-an-image/export-an-image-project',
      }, chapter);
      const ui = chapter.checkpoint.ui;
      if (ui?.step !== 'publish') return;
      // Bring Image into view, with the session settings this checkpoint names.
      for (const name of [/^Checks/, /^Embed/]) {
        const section = page.getByRole('button', { name });
        if (await section.getAttribute('aria-expanded') === 'true') await section.click();
      }
      if (ui.format && ui.format !== 'png')
        await page.getByRole('radiogroup', { name: 'Format', exact: true }).getByText(ui.format.toUpperCase(), { exact: true }).click();
      if (ui.size === 'social') {
        await page.getByRole('button', { name: /Size$/ }).click();
        await page.getByRole('option', { name: /^Social card/ }).click();
      }
      if (ui.chartOnly === 'true') {
        await page.getByText('Chart only, without title and footer', { exact: true }).click();
        await expect(page.getByRole('checkbox', { name: 'Chart only, without title and footer', exact: true })).toBeChecked();
      }
    },
    perform: async (_page, step) => step.kind === 'click' && step.target.role === 'button' && step.target.name === 'Export image',
  },
  {
    id: EMBED_ID, script: EMBED_SCRIPT, pasted: {},
    startModule: 'docs-demos/share/embed-on-your-site/embed-on-your-site-project',
    seed: async (page, chapter) => {
      await seedChapter(page, {
        id: EMBED_ID, script: EMBED_SCRIPT, pasted: {},
        startModule: 'docs-demos/share/embed-on-your-site/embed-on-your-site-project',
      }, chapter);
      const address = chapter.checkpoint.ui?.address;
      if (address) await page.getByRole('textbox', { name: 'Site address', exact: true }).fill(address);
      if (chapter.checkpoint.ui?.code === 'iframe')
        await page.getByRole('radiogroup', { name: 'Code', exact: true }).getByText('Iframe', { exact: true }).click();
    },
    perform: async (_page, step) => step.kind === 'click' && step.target.role === 'button' && (step.target.name === 'Download embed' || step.target.name === 'Copy'),
  },
  {
    id: ASK_ID,
    script: ASK_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/assistant/ask-the-assistant/ask-the-assistant-project',
    seed: async (page, chapter) => {
      // Default project seeding, followed by the real connection UI. Only the external model is recorded.
      await seedChapter(page, {
        id: ASK_ID, script: ASK_SCRIPT, pasted: {},
        startModule: 'docs-demos/assistant/ask-the-assistant/ask-the-assistant-project',
      }, chapter);
      const base = 'http://localhost:11434/v1';
      await page.route(`${base}/**`, async route => {
        if (route.request().method() === 'GET') {
          await route.fulfill({ json: { data: [{ id: 'docs-model' }] } });
          return;
        }
        const frame = (delta: unknown, finish_reason: string | null) =>
          `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
        await route.fulfill({ contentType: 'text/event-stream', body:
          frame({ role: 'assistant', content: 'The scripted reply is complete.' }, null) +
          frame({}, 'stop') + 'data: [DONE]\n\n',
        });
      });
      await page.getByRole('button', { name: 'Assistant', exact: true }).click();
      await page.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
      await page.getByRole('textbox', { name: 'Base URL', exact: true }).fill(base);
      await page.getByRole('textbox', { name: 'Model', exact: true }).fill('docs-model');
      await page.getByRole('button', { name: 'Connect', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
    },
  },
  {
    id: THEME_ID,
    script: THEME_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/style/use-a-theme/use-a-theme-project',
  },
  {
    id: CHOOSE_TYPE_ID,
    script: CHOOSE_TYPE_SCRIPT,
    pasted: {},
    startModule: 'docs-demos/make-the-chart/choose-a-chart-type/choose-a-chart-type-project',
    seed: async (page, chapter) => {
      await seedChapter(page, {
        id: CHOOSE_TYPE_ID,
        script: CHOOSE_TYPE_SCRIPT,
        pasted: {},
        startModule: 'docs-demos/make-the-chart/choose-a-chart-type/choose-a-chart-type-project',
      }, chapter);
      if (chapter.checkpoint.ui?.question === 'change') {
        await page.getByRole('button', { name: /What do you want to show\?$/ }).click();
        await page.getByRole('option', { name: 'Change over time', exact: true }).click();
      }
    },
    perform: async (page, step, locator) => {
      if (step.kind !== 'scrollWithin') return false;
      // The editor's tabpanel delegates overflow to the inspector's scroll pane.
      await expect(targetLocator(page, step.container)).toBeVisible();
      await locator.scrollIntoViewIfNeeded();
      return true;
    },
  },
];

/**
 * The registered walkthroughs, each with its drift source.
 * @throws When a registered walkthrough has no source in {@link DRIFT_DEMOS}, or a source's chapters
 * no longer match the registered metadata's captions.
 */
export async function registeredWalkthroughs(): Promise<DriftDemo[]> {
  const found: DriftDemo[] = [];
  for (const entry of demoEntries.filter((candidate) => candidate.kind === 'walkthrough')) {
    const demo = DRIFT_DEMOS.find((candidate) => candidate.id === entry.id);
    if (!demo)
      throw new Error(
        `The walkthrough "${entry.id}" has no drift source. Add it to DRIFT_DEMOS in e2e/support/docs-demos.ts.`,
      );
    const meta = await entry.meta();
    const registered = meta.chapters.map((chapter) => chapter.caption);
    const scripted = demo.script.map((chapter) => chapter.caption);
    if (registered.join('\n') !== scripted.join('\n'))
      throw new Error(
        `The drift source for "${entry.id}" does not match its registered chapters. Registered: ${JSON.stringify(registered)}; script: ${JSON.stringify(scripted)}.`,
      );
    found.push(demo);
  }
  return found;
}

/** The route hash a checkpoint's `step` and `tab` name for the seeded chart. */
function chartHash(ui: Readonly<Record<string, string>>): string {
  const step = ui.step ?? 'visualize';
  return step === 'visualize'
    ? `#/chart/${SEEDED_CHART}/visualize/${ui.tab ?? 'refine'}`
    : `#/chart/${SEEDED_CHART}/${step}`;
}

/** Core's JSON imports need Bun rather than Playwright's loader. Batch every seed in one process. */
const PROJECT_SCRIPT = `
import { projectAtCalls } from ${JSON.stringify(path.join(SITE_SRC, 'test/docs-demo-project'))};
const seeds = JSON.parse(await Bun.stdin.text());
const projects = {};
for (const [key, { module, calls }] of Object.entries(seeds)) {
  try {
    const { start } = await import(module);
    projects[key] = projectAtCalls(start(), calls);
  } catch (error) {
    projects[key] = { error: error instanceof Error ? error.message : String(error) };
  }
}
console.log(JSON.stringify(projects));
`;

/** The seeded draft's JSON text and the title the library shows for it. */
type SeededProject = { json: string; title: string };
type SeedOutput = { project?: unknown; title?: unknown; error?: string };
let seededProjects: Record<string, SeedOutput> | undefined;

function seedKey(module: string, calls: DemoChapter['checkpoint']['calls']): string {
  return JSON.stringify([module, calls]);
}

/** The checkpoint's project, cached with all other chapters in this worker. Failures name its demo and calls. */
function projectAt(demo: DriftDemo, calls: DemoChapter['checkpoint']['calls']): SeededProject {
  if (!demo.startModule)
    throw new Error(`No start project is wired for the walkthrough "${demo.id}". Set its startModule in DRIFT_DEMOS in e2e/support/docs-demos.ts.`);
  const failure = (reason: string) =>
    new Error(`Seeding "${demo.id}" with the calls ${JSON.stringify(calls)} failed: ${reason}`);
  const runSeeds = (seeds: Record<string, { module: string; calls: DemoChapter['checkpoint']['calls'] }>): Record<string, SeedOutput> => {
    let output: string;
    try {
      output = execFileSync('bun', ['-e', PROJECT_SCRIPT], {
        input: JSON.stringify(seeds),
        encoding: 'utf8', timeout: 30_000, stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (error) {
      const stderr = error instanceof Error && 'stderr' in error && typeof error.stderr === 'string'
        ? error.stderr.trim() : '';
      throw failure(stderr || (error instanceof Error ? error.message : String(error)));
    }
    try {
      return JSON.parse(output);
    } catch {
      throw failure(`the seed script's output is not JSON: ${output.slice(0, 200)}`);
    }
  };
  if (!seededProjects) {
    const seeds: Record<string, { module: string; calls: DemoChapter['checkpoint']['calls'] }> = {};
    for (const source of DRIFT_DEMOS) {
      if (!source.startModule) continue;
      for (const chapter of source.script) {
        const calls = chapter.checkpoint.calls;
        seeds[seedKey(source.startModule, calls)] = {
          module: path.join(SITE_SRC, source.startModule), calls,
        };
      }
    }
    seededProjects = runSeeds(seeds);
  }
  const key = seedKey(demo.startModule, calls);
  if (!Object.hasOwn(seededProjects, key)) {
    // Custom seeders may request checkpoints the declared scripts never use. Cache those too.
    Object.assign(seededProjects, runSeeds({
      [key]: { module: path.join(SITE_SRC, demo.startModule), calls },
    }));
  }
  const seeded = seededProjects[key];
  if (!seeded) throw failure("the seed script's output omitted the requested project");
  if (seeded?.error) throw failure(seeded.error);
  if (typeof seeded?.title !== 'string' || seeded.project === undefined)
    throw failure(`the seed script's output has no project and title: ${JSON.stringify(seeded)?.slice(0, 200)}`);
  return { json: JSON.stringify(seeded.project), title: seeded.title };
}

/**
 * Opens the built editor in the state chapter `chapter` starts in: the library or the new-chart
 * screen with the pasted text, or the seeded chart at the step and tab its checkpoint names.
 * @throws When the checkpoint's calls refuse on the start project, or `paste` names no text.
 */
export async function seedChapter(page: Page, demo: DriftDemo, chapter: DemoChapter): Promise<void> {
  if (demo.seed) {
    await demo.seed(page, chapter);
    return;
  }
  const { calls, ui = {} } = chapter.checkpoint;
  if (ui.step === 'charts') {
    await page.goto('./#/');
    await expect(page.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
    return;
  }
  if (ui.step === 'new') {
    await page.goto('./#/new');
    const box = page.getByRole('textbox', { name: 'Your data', exact: true });
    await expect(box).toBeVisible();
    if (ui.paste) {
      const text = demo.pasted[ui.paste];
      if (text === undefined)
        throw new Error(`${demo.id} pastes "${ui.paste}", which its drift source does not define.`);
      await box.fill(text);
    }
    return;
  }
  const seeded = projectAt(demo, calls);
  await seedLegacyDraft(page, seeded.json);
  // The draft becomes the chart "legacy-draft" when the library first loads; a chart hash on that
  // first load would find nothing yet.
  await openLibrary(page);
  await expect(libraryChart(page, seeded.title)).toBeVisible();
  await openEditor(page, chartHash(ui));
}

/** The editor control a script target names, by ARIA role and accessible name. */
export function targetLocator(page: Page, target: DemoTarget): Locator {
  const role = target.role as Parameters<Page['getByRole']>[0];
  const name = typeof target.name === 'string' ? { name: target.name, exact: true } : { name: target.name };
  return target.within ? targetLocator(page, target.within).getByRole(role, name) : page.getByRole(role, name);
}

/** A target as the failure message names it: `link "New chart"`. */
export function describeTarget(target: DemoTarget): string {
  const name = typeof target.name === 'string' ? `"${target.name}"` : String(target.name);
  return `${target.role} ${name}`;
}

/** What the script does at a step, so the next step's target is reachable. Pointer moves and settles do nothing. */
async function perform(step: DemoStep, locator: Locator): Promise<void> {
  if (step.kind === 'type' || step.kind === 'paste') {
    await locator.first().fill(step.text);
    return;
  }
  if (step.kind !== 'click') return;
  // A seeded project has no undo history, so its Undo and Redo are disabled; the control exists, which is the check.
  const isHistoryButton =
    step.target.role === 'button' &&
    ['Undo', 'Redo'].some((label) =>
      typeof step.target.name === 'string' ? step.target.name === label : step.target.name.test(label),
    );
  if (isHistoryButton && (await locator.first().isDisabled())) return;
  await expect(locator.first()).toBeEnabled();
  // React Aria hides the input of a radio or checkbox; its label takes the press.
  const inputType = await locator.first().evaluate((element) => (element as HTMLInputElement).type);
  if (inputType === 'radio' || inputType === 'checkbox')
    await locator.first().locator('xpath=ancestor::label[1]').click();
  else await locator.first().click();
}

/**
 * Looks up every non-proxy target of chapter `index` (0-based) in the editor, in script order, doing
 * the clicks and typing between them that open the next control.
 * @throws When a target is missing, naming the demo id, the chapter and the target's `role "name"`.
 */
export async function expectTargets(
  page: Page,
  demo: DriftDemo,
  index: number,
): Promise<void> {
  const chapter = demo.script[index];
  for (const step of chapter.steps) {
    if (!('target' in step) || step.target.proxy) continue;
    const locator = targetLocator(page, step.target);
    await expect(
      locator.first(),
      `${demo.id}, chapter ${index + 1}: the editor has no ${describeTarget(step.target)}. Update the demo's script or lookalike to the editor's label.`,
    ).toBeAttached();
    if (!(await demo.perform?.(page, step, locator))) await perform(step, locator);
  }
}

/** The built docs site's origin, set by the root Playwright config. */
function siteOrigin(): string {
  const origin = process.env.STUDIO_SITE_ORIGIN;
  if (!origin)
    throw new Error('STUDIO_SITE_ORIGIN is not set; run the drift check through playwright.config.ts.');
  return origin;
}

/**
 * The walkthrough's panel on the built docs page after pressing chapter `index`'s step button, as PNG.
 * @throws When the page, the walkthrough group, the step or the panel is missing, naming the demo and chapter.
 */
async function captureDemoPanel(page: Page, demo: DriftDemo, index: number): Promise<Buffer> {
  const failure = (missing: string, cause?: unknown) =>
    new Error(`${demo.id}, chapter ${index + 1}: the docs site capture failed, ${missing}.`, { cause });
  const entry = demoEntries.find((candidate) => candidate.id === demo.id);
  if (!entry) throw failure('the demo is not registered');
  const { title } = await entry.meta();
  const response = await page.goto(`${siteOrigin()}/${demo.id}/`);
  if (!response?.ok())
    throw failure(`the page /${demo.id}/ answered ${response?.status() ?? 'nothing'}`);
  const caption = demo.script[index].caption;
  const group = page.getByRole('group', { name: `Walkthrough: ${title}`, exact: true });
  const step = group.getByRole('button', { name: caption, exact: true });
  try {
    await step.click();
    await expect(step).toHaveAttribute('aria-current', 'step');
  } catch (error) {
    throw failure(`no step button "${caption}" in the group "Walkthrough: ${title}"`, error);
  }
  // The panel is a layout cell with no role or name, so the crop uses its class.
  try {
    return await group.locator('.walkthrough-panel').screenshot();
  } catch (error) {
    throw failure('the walkthrough panel was not found', error);
  }
}

/** Puts two PNGs in one image, labeled Editor and Demo, in a throwaway page. */
async function composeSideBySide(page: Page, editor: Buffer, demoPanel: Buffer): Promise<Buffer> {
  const figure = (label: string, png: Buffer) =>
    `<figure style="margin:0"><figcaption style="font:600 16px sans-serif;margin-bottom:8px">${label}</figcaption><img src="data:image/png;base64,${png.toString('base64')}"></figure>`;
  await page.setContent(
    `<body style="margin:16px;background:#fff"><div style="display:flex;gap:24px;align-items:flex-start">${figure('Editor', editor)}${figure('Demo', demoPanel)}</div></body>`,
  );
  await expect(page.locator('img')).toHaveCount(2);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  return page.screenshot({ fullPage: true });
}

/**
 * Saves the editor and the docs demo side by side at the checkpoint to
 * `<project outputDir>/docs-demo-drift/<demo>/<chapter>.png`; returns the path.
 * @throws When the demo side cannot be captured, naming the demo, the chapter and what was missing.
 */
export async function captureSideBySide(page: Page, demo: DriftDemo, index: number): Promise<string> {
  const folder = path.join(test.info().project.outputDir, 'docs-demo-drift', demo.id);
  await mkdir(folder, { recursive: true });
  const editor = await page.screenshot();
  const scratch = await page.context().newPage();
  try {
    const demoPanel = await captureDemoPanel(scratch, demo, index);
    const file = path.join(folder, `${index + 1}.png`);
    await writeFile(file, await composeSideBySide(scratch, editor, demoPanel));
    return file;
  } finally {
    await scratch.close();
  }
}
