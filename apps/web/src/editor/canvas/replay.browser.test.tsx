/** Replay plays chart entrances without resetting editor selection. */
import { expect, onTestFinished, test, vi } from 'vitest';
import { annotationRow } from '../../test/annotate-step';
import { details, pinObservation } from '../../test/canvas-step';
import { goToStep } from '../../test/data-step';
import { annotatedProject } from '../../test/fixtures/annotate-projects';
import { renderStudio } from '../../test/studio';
import { chooseSample, preview, type Studio } from '../../test/visualize-step';

async function replayWithPinnedEvidence(studio: Studio) {
  await goToStep(studio, 'Publish');
  await pinObservation(studio);
  const evidence = details(studio);
  const values = () =>
    evidence
      .getByRole('definition')
      .elements()
      .map((value) => value.textContent);
  await expect.poll(values).toEqual(['2019-01-01', '280', 'Amazon']);
  const chart = await preview(studio).findElement();
  await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
  await studio.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect.poll(() => chart.querySelector('.oc-animate')).not.toBeNull();
  await expect.element(evidence.getByRole('heading', { name: 'Pinned evidence' })).toBeVisible();
  await expect.poll(values).toEqual(['2019-01-01', '280', 'Amazon']);
}

test('Replay on Annotate plays the entrance and keeps the selected note outlined', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: annotatedProject(),
  });
  await preview(studio).getByText('Peak', { exact: true }).click();
  const chart = await preview(studio).findElement();
  await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
  expect(chart.querySelector('.oc-selection-overlay')).not.toBeNull();
  await studio.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect.poll(() => chart.querySelector('.oc-animate')).not.toBeNull();
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
  expect(chart.querySelector('.oc-selection-overlay')).not.toBeNull();
  await replayWithPinnedEvidence(studio);
});

test('Replay on Refine plays the entrance in the current chart container', async () => {
  const studio = await renderStudio();
  const chart = await preview(studio).findElement();
  await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
  await studio.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect.poll(() => chart.querySelector('.oc-animate')).not.toBeNull();
  expect(chart.querySelector('.oc-selection-overlay')).toBeNull();
  await replayWithPinnedEvidence(studio);
});

test('Replay plays the entrance for a reader who asks for reduced motion', async () => {
  const studio = await renderStudio();
  const chart = await preview(studio).findElement();
  await expect.poll(() => chart.querySelector('.oc-animate')).toBeNull();
  // Chromium's media setting is fixed for the run; OpenChart reads it through matchMedia when
  // Replay is pressed. Set after the opening draw has settled, so the check starts from a chart
  // with no entrance running.
  const original = window.matchMedia.bind(window);
  const reduced = vi
    .spyOn(window, 'matchMedia')
    .mockImplementation((query) =>
      original(query === '(prefers-reduced-motion: reduce)' ? 'all' : query),
    );
  onTestFinished(() => reduced.mockRestore());
  await studio.getByRole('button', { name: 'Replay', exact: true }).click();
  await expect.poll(() => chart.querySelector('.oc-animate')).not.toBeNull();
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
