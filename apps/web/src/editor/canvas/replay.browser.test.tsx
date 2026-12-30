/** Replay plays chart entrances without resetting editor selection. */
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { expect, test, vi } from 'vitest';
import { annotationRow } from '../../test/annotate-step';
import { details, pinObservation } from '../../test/canvas-step';
import { goToStep } from '../../test/data-step';
import { annotatedProject } from '../../test/fixtures/annotate-projects';
import { emulateReducedMotion } from '../../test/reduced-motion';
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
  // Set after the opening draw has settled, so the check starts from a chart with no entrance
  // running.
  await emulateReducedMotion();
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

test('clicking a line during its entrance selects that series', async () => {
  const project = authored(
    'line',
    (chart) => {
      chart.animation = { enter: { duration: 3000 } };
      chart.endpointLabels = false;
    },
    'year,company,revenue\n2021-01-01,Acme,10\n2022-01-01,Acme,15\n2023-01-01,Acme,20\n2021-01-01,Beta,30\n2022-01-01,Beta,35\n2023-01-01,Beta,40',
  );
  const studio = await renderStudio({ project });
  const paper = preview(studio);
  const chart = await paper.findElement();
  const line = paper.getByLabelText('Beta: line with 3 data points', { exact: true });
  await line.findElement();
  const animations = chart.getAnimations({ subtree: true });
  expect(animations.length).toBeGreaterThan(0);
  for (const animation of animations) {
    animation.pause();
    animation.currentTime = 100;
  }
  // Three evenly spaced observations put the middle one halfway along the stroke.
  const bounds = line.element().getBoundingClientRect();
  const area = chart.getBoundingClientRect();
  await paper.click({
    position: {
      x: bounds.left + bounds.width / 2 - area.left,
      y: bounds.top + bounds.height / 2 - area.top,
    },
  });
  await expect
    .element(paper.getByText('Selected Series: Beta', { exact: true }))
    .toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Beta color', exact: true }))
    .toHaveFocus();
  for (const animation of animations) animation.finish();
});
