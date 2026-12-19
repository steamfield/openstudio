/** Every sample composition renders a stable chart that fits the page, with no error shown. */

import { expect, test } from 'vitest';
import { renderStudio } from '../test/studio';
import { chooseSample, preview, type Studio } from '../test/visualize-step';

const SAMPLES = [
  { name: 'Change over time', label: '2024' },
  { name: 'A clear comparison' },
  { name: 'Parts of the whole', label: '2022' },
  { name: 'Spread & outliers' },
  { name: 'Before & after' },
  { name: 'A geographic lens', feature: true },
  { name: 'The details matter' },
  { name: 'Build a narrative' },
  { name: 'Two measures at once', label: 'United States' },
  { name: 'Side by side', label: 'Germany' },
  { name: 'A long record', label: '1.5 °C' },
] as const;

/** Resolves after `count` animation frames. */
async function frames(count: number): Promise<void> {
  for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
}

async function paperHeight(studio: Studio): Promise<number> {
  return (await preview(studio).findElement()).getBoundingClientRect().height;
}

const VIEWPORTS = [
  { label: 'desktop', width: 1280, height: 900 },
  { label: 'Phone preview', width: 1280, height: 900 },
];

test.each(VIEWPORTS.flatMap((viewport) => SAMPLES.map((sample) => ({ ...sample, viewport }))))(
  'the "$name" sample renders within the page at a stable height on $viewport.label',
  async (sample) => {
    const studio = await renderStudio({ hash: '#/data', viewport: sample.viewport });
    await chooseSample(studio, sample.name);
    const paper = preview(studio);
    if (sample.viewport.label === 'Phone preview') {
      await studio
        .getByRole('radiogroup', { name: 'Preview width' })
        .getByText('Phone', { exact: true })
        .click();
      await expect.poll(() => paper.element().clientWidth).toBe(320);
    }
    await expect.element(paper).toBeVisible();
    await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
    await expect.poll(() => paperHeight(studio)).toBeGreaterThan(200);
    // The renderer removes its entrance state after a finite settling window.
    await expect
      .poll(() => paper.element().querySelector('.oc-animate'), { timeout: 10_000 })
      .toBeNull();
    await frames(2);
    const height = await paperHeight(studio);
    expect(height).toBeLessThan(1800);
    await frames(8);
    expect(Math.abs((await paperHeight(studio)) - height)).toBeLessThan(1);
    expect(
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ).toBeLessThanOrEqual(1);
    if ('label' in sample)
      await expect.element(paper.getByText(sample.label, { exact: true }).first()).toBeVisible();
    if ('feature' in sample)
      await expect
        .element(paper.getByRole('listitem', { name: /^United States of America:/ }))
        .toBeVisible();
  },
);
