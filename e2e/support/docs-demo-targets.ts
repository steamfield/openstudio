/**
 * Looking up a walkthrough script's targets in the built editor for the docs demo drift check: the
 * control a target names, its failure wording and the clicks and typing that open the next control.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import type { DemoStep, DemoTarget } from '../../apps/site/src/test/docs-demo-scripts';
import type { DriftDemo } from './docs-demos';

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
