import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DemoChapter, DemoStep, DemoTarget } from '../../apps/site/src/demo/authoring';
import { demoEntries } from '../../apps/site/src/demo/registry';
import {
  FIRST_CHART_ID,
  FIRST_CHART_SCRIPT,
  FIRST_CHART_TSV,
} from '../../apps/site/src/docs-demos/get-started/first-chart';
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

const site = (file: string) => JSON.stringify(path.join(SITE_SRC, file));

/**
 * Prints `{ project, title }` for the project W1's calls make from its start project. It runs under Bun because core reads
 * its own package.json with a JSON import, which Playwright's loader refuses.
 */
const PROJECT_SCRIPT = `
import { start } from ${site('docs-demos/get-started/first-chart-project')};
import { playCalls } from ${site('demo/state/demo-history')};
import { demoContext } from ${site('lib/studio-demo')};
import { titleOf } from ${site('lib/studio-data')};
const calls = JSON.parse(process.argv[1]);
const { project } = playCalls(start(), calls, demoContext('drift'));
console.log(JSON.stringify({ project, title: titleOf(project) }));
`;

/** The seeded draft's JSON text and the title the library shows for it. */
type SeededProject = { json: string; title: string };

/**
 * The project the checkpoint's calls make from the walkthrough's start project.
 * @throws When `demoId` is not W1 (its start project is the only one wired here), or the seed
 * script fails, times out or prints something other than `{ project, title }`.
 */
function projectAt(demoId: string, calls: DemoChapter['checkpoint']['calls']): SeededProject {
  if (demoId !== FIRST_CHART_ID)
    throw new Error(`No start project is wired for the walkthrough "${demoId}". Add it to projectAt in e2e/support/docs-demos.ts.`);
  const failure = (reason: string) =>
    new Error(`Seeding "${demoId}" with the calls ${JSON.stringify(calls)} failed: ${reason}`);
  let output: string;
  try {
    output = execFileSync('bun', ['-e', PROJECT_SCRIPT, JSON.stringify(calls)], {
      encoding: 'utf8',
      timeout: 30_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw failure(stderr || (error as Error).message);
  }
  let seeded: { project?: unknown; title?: unknown };
  try {
    seeded = JSON.parse(output);
  } catch {
    throw failure(`the seed script's output is not JSON: ${output.slice(0, 200)}`);
  }
  if (typeof seeded.title !== 'string' || seeded.project === undefined)
    throw failure(`the seed script's output has no project and title: ${output.slice(0, 200)}`);
  return { json: JSON.stringify(seeded.project), title: seeded.title };
}

/**
 * Opens the built editor in the state chapter `chapter` starts in: the library or the new-chart
 * screen with the pasted text, or the seeded chart at the step and tab its checkpoint names.
 * @throws When the checkpoint's calls refuse on the start project, or `paste` names no text.
 */
export async function seedChapter(page: Page, demo: DriftDemo, chapter: DemoChapter): Promise<void> {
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
  const seeded = projectAt(demo.id, calls);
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
  return page.getByRole(role, name);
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
    await perform(step, locator);
  }
}

/** Saves the editor at the checkpoint to `<project outputDir>/docs-demo-drift/<demo>/<chapter>.png`; returns the path. */
export async function captureEditor(page: Page, demo: DriftDemo, index: number): Promise<string> {
  const folder = path.join(test.info().project.outputDir, 'docs-demo-drift', demo.id);
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, `${index + 1}.png`);
  await page.screenshot({ path: file });
  return file;
}
