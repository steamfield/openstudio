import type { Locator, Page } from '@playwright/test';
import type { DemoStep } from '../../apps/site/src/test/docs-demo-scripts';

/** The shared D6 runner leaves pointer moves alone; W5 needs a real hover. */
export async function performCheckColumns(_page: Page, step: DemoStep, locator: Locator): Promise<boolean> {
  if (step.kind !== 'hover') return false;
  await locator.first().hover();
  return true;
}
