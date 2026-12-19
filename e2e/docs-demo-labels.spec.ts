import { expect, test } from '@playwright/test';
import { chapter, click } from '../apps/site/src/test/docs-demo-scripts';
import {
  DRIFT_DEMOS,
  type DriftDemo,
  registeredWalkthroughs,
  seedChapter,
} from './support/docs-demos';
import { captureSideBySide } from './support/docs-demo-side-by-side';
import { expectTargets } from './support/docs-demo-targets';

/**
 * D6: every walkthrough target (role and name) exists in the built editor at the chapter's
 * checkpoint, so a renamed editor label fails here instead of leaving a demo that points at nothing.
 * Boundary: the built app, because the check reads the real editor bundle the site's lookalike copies.
 * Each chapter is its own test, on a fresh page, because a seeded draft is migrated on the first load.
 */

test.use({ viewport: { width: 1280, height: 900 } });

test('every registered walkthrough has a drift source that matches its chapters', async () => {
  const registered = await registeredWalkthroughs();
  expect(registered.map((demo) => demo.id)).toEqual(DRIFT_DEMOS.map((demo) => demo.id));
});

for (const demo of DRIFT_DEMOS) {
  for (const [index, scripted] of demo.script.entries()) {
    test(`${demo.id} chapter ${index + 1} finds its targets in the editor`, async ({ page }) => {
      await seedChapter(page, demo, scripted);
      if (process.env.DOCS_DRIFT_CAPTURES === '1') {
        const capture = await captureSideBySide(page, demo, index);
        test.info().annotations.push({ type: 'capture', description: capture });
      }
      await expectTargets(page, demo, index);
    });
  }
}

test('a renamed target fails naming the demo, the chapter and the role and name', async ({ page }) => {
  const fixture: DriftDemo = {
    id: 'fixture/rename',
    startModule: 'docs-demos/get-started/first-chart-project',
    pasted: {},
    script: [
      chapter('Open New chart.', [click({ role: 'link', name: 'Make a chart' })], {
        calls: [],
        ui: { step: 'charts' },
      }),
    ],
  };
  await seedChapter(page, fixture, fixture.script[0]);
  await expect(page.getByRole('link', { name: 'New chart', exact: true })).toBeVisible();
  await expect(expectTargets(page, fixture, 0)).rejects.toThrow(
    /fixture\/rename, chapter 1: the editor has no link "Make a chart"/,
  );
});


test('a checkpoint outside the declared batch seeds its requested project', async ({ page }) => {
  const title = 'A checkpoint outside the walkthrough';
  const fixture: DriftDemo = {
    id: 'fixture/extra-checkpoint',
    startModule: 'docs-demos/get-started/first-chart-project',
    pasted: {},
    script: [chapter('An extra checkpoint.', [], {
      calls: [{ name: 'text.set', input: { key: 'title', text: title } }],
      ui: { step: 'visualize', tab: 'annotate' },
    })],
  };
  await seedChapter(page, fixture, fixture.script[0]);
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(title);
});
