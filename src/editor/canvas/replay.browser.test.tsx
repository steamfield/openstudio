/** Replay plays chart entrances without resetting editor selection. */
import { expect, test, vi } from 'vitest';
import { annotationRow } from '../../test/annotate-step';
import { annotatedProject } from '../../test/fixtures/annotate-projects';
import { renderStudio } from '../../test/studio';
import { chooseSample, preview } from '../../test/visualize-step';

test('Replay on Annotate plays the entrance and keeps the selected note outlined', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: annotatedProject(),
  });
  await preview(studio).getByText('Peak', { exact: true }).click();
  const chart = await preview(studio).findElement();
  const container = chart.querySelector('svg')?.parentElement;
  await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
  expect(chart.querySelector('.oc-selection-overlay')).not.toBeNull();
  await studio.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect.poll(() => chart.querySelector('.oc-animate')).not.toBeNull();
  expect(container?.isConnected).toBe(true);
  expect(chart.querySelector('svg')?.parentElement).toBe(container);
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
  expect(chart.querySelector('.oc-selection-overlay')).not.toBeNull();
});

test('Replay on Refine plays the entrance in the current chart container', async () => {
  const studio = await renderStudio();
  const chart = await preview(studio).findElement();
  const container = chart.querySelector('svg')?.parentElement;
  await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
  await studio.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect.poll(() => chart.querySelector('.oc-animate')).not.toBeNull();
  expect(container?.isConnected).toBe(true);
  expect(chart.querySelector('svg')?.parentElement).toBe(container);
  expect(chart.querySelector('.oc-selection-overlay')).toBeNull();
});

test('Replay on a table still plays its entrance', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'The details matter');
  const chart = await preview(studio).findElement();
  await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
  await studio.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect.poll(() => chart.querySelector('.oc-animate')).not.toBeNull();
});

test('an ended entrance stays ended when Replay is not pressed', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const studio = await renderStudio();
    const chart = await preview(studio).findElement();
    await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
    const svg = chart.querySelector('svg');
    await vi.advanceTimersByTimeAsync(5000);
    expect(chart.querySelector('.oc-animate')).toBeNull();
    expect(chart.querySelector('svg')).toBe(svg);
  } finally {
    vi.useRealTimers();
  }
});
