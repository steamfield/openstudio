import { singleLineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { describe, expect, test } from 'vitest';
import { annotationRow } from '../../../test/annotate-step';
import { goToTab } from '../../../test/data-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { emulateReducedMotion } from '../../../test/reduced-motion';
import { renderStudio } from '../../../test/studio';
import {
  chooseSample,
  goToStep,
  preview,
  readDocument,
  type Studio,
  sectionHead,
  select,
} from '../../../test/visualize-step';

async function axisClick(studio: Studio, axis: 'x' | 'y') {
  await preview(studio)
    .getByText(axis === 'x' ? '2020' : 'Revenue · $ billions', { exact: true })
    .first()
    .click();
}

async function endpointClick(studio: Studio) {
  await preview(studio)
    .getByRole('list', { name: 'Endpoint labels', exact: true })
    .getByText('Amazon', { exact: true })
    .click();
}

test('the vertical axis displays its edited title', async () => {
  const studio = await renderStudio();
  const title = studio.getByRole('textbox', { name: 'Y axis title', exact: true });
  await title.fill('Revenue in billions');
  await studio.userEvent.tab();
  await expect
    .element(preview(studio).getByText('Revenue in billions', { exact: true }))
    .toBeVisible();
});

test('clearing Show axis hides the vertical axis', async () => {
  const studio = await renderStudio();
  const title = preview(studio).getByText('Revenue · $ billions', { exact: true });
  await expect.element(title).toBeVisible();
  const axis = studio.getByRole('group', { name: /^Vertical axis/ });
  (await axis.getByRole('checkbox', { name: 'Show axis', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(title).not.toBeInTheDocument();
  expect(await readDocument(studio)).toMatchObject({ encoding: { y: { axis: false } } });
});

test('Include zero sets a zero baseline for the vertical axis', async () => {
  const studio = await renderStudio();
  await select(studio, /Zero baseline$/, 'Include zero');
  expect(await readDocument(studio)).toMatchObject({ encoding: { y: { scale: { zero: true } } } });
});

test('Turning off Show values removes the bar labels', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const chart = preview(studio);
  const values = ['1.46B', '1.41B', '347M', '285M', '255M', '240M', '217M', '175M', '144M', '135M'];
  const labels = values.map((value) => chart.getByText(value, { exact: true }));
  for (const label of labels) await expect.element(label).toBeVisible();
  await studio.getByText('Show values', { exact: true }).click();
  for (const label of labels) await expect.element(label).not.toBeInTheDocument();
  expect(await readDocument(studio)).toMatchObject({ labels: { density: 'none', format: '.3~s' } });
});

/** Canvas selection opens and marks only its corresponding inspector section. */
describe('canvas selection opens and marks only its inspector section', () => {
  test('clicking an axis marks only its section and Clear removes the engine outline', async () => {
    const studio = await renderStudio();
    await axisClick(studio, 'x');
    const horizontal = studio.getByRole('heading', { name: /^Horizontal axis/ });
    await expect
      .element(horizontal.getByRole('button', { name: 'Clear the selection', exact: true }))
      .toBeVisible();
    await expect
      .element(studio.getByRole('button', { name: 'Clear the selection', exact: true }))
      .toHaveLength(1);
    await expect
      .poll(
        () =>
          studio
            .getByText('Click any part of the chart to change it.', { exact: true })
            .elements()
            .filter((element) => element.checkVisibility()).length,
      )
      .toBe(1);
    const chart = await preview(studio).findElement();
    expect(chart.querySelector('.oc-selection-overlay')).not.toBeNull();
    await horizontal.getByRole('button', { name: 'Clear the selection', exact: true }).click();
    await expect
      .element(studio.getByRole('button', { name: 'Clear the selection', exact: true }))
      .not.toBeInTheDocument();
    expect(chart.querySelector('.oc-selection-overlay')).toBeNull();
  });

  test('a selected series marks its color row and only a new part reveals a collapsed section', async () => {
    const studio = await renderStudio();
    await endpointClick(studio);
    const colors = studio.getByRole('heading', { name: /^Colors/ });
    await expect
      .element(colors.getByRole('button', { name: 'Clear the selection', exact: true }))
      .toBeVisible();
    expect(
      (await studio.getByRole('textbox', { name: 'Amazon color', exact: true }).findElement())
        .closest('[aria-current]')
        ?.getAttribute('aria-current'),
    ).toBe('true');
    expect(
      (
        await studio.getByRole('textbox', { name: 'Alphabet color', exact: true }).findElement()
      ).closest('[aria-current]'),
    ).toBeNull();
    await expect
      .element(studio.getByText('Series, custom colors', { exact: true }))
      .not.toBeInTheDocument();
    await sectionHead(studio, 'Colors').click();
    await axisClick(studio, 'x');
    await endpointClick(studio);
    await expect.element(sectionHead(studio, 'Colors')).toHaveAttribute('aria-expanded', 'true');
    await sectionHead(studio, 'Colors').click();
    await endpointClick(studio);
    await expect.element(sectionHead(studio, 'Colors')).toHaveAttribute('aria-expanded', 'false');
  });

  test('an axis click from Layout opens Refine and a note click opens Annotate', async () => {
    const studio = await renderStudio({ project: annotatedProject() });
    await goToTab(studio, 'Layout');
    await axisClick(studio, 'y');
    expect(location.hash).toMatch(/\/visualize\/refine$/);
    await expect
      .element(
        studio
          .getByRole('heading', { name: /^Vertical axis/ })
          .getByRole('button', { name: 'Clear the selection', exact: true }),
      )
      .toBeVisible();
    await preview(studio).getByText('Peak', { exact: true }).click();
    expect(location.hash).toMatch(/\/visualize\/annotate$/);
    await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
    await axisClick(studio, 'x');
    expect(location.hash).toMatch(/\/visualize\/refine$/);
  });

  test('Publish pins a bar while Refine title clicks open Text', async () => {
    const studio = await renderStudio();
    await chooseSample(studio, 'A clear comparison');
    await preview(studio)
      .getByText('Two countries, more than a billion people each', { exact: true })
      .click();
    await expect
      .element(studio.getByRole('button', { name: 'Clear the selection', exact: true }))
      .toBeVisible();
    await expect.element(studio.getByRole('textbox', { name: 'Title', exact: true })).toHaveFocus();
    await goToStep(studio, 'Publish');
    const hash = location.hash;
    await preview(studio).getByLabelText('India: 1.5B', { exact: true }).click();
    expect(location.hash).toBe(hash);
    await expect
      .element(studio.getByRole('heading', { name: 'Pinned evidence', exact: true }))
      .toBeVisible();
  });

  test('clicking an endpoint label marks its series color row', async () => {
    const studio = await renderStudio();
    await endpointClick(studio);
    await expect
      .element(
        studio
          .getByRole('heading', { name: /^Colors/ })
          .getByRole('button', { name: 'Clear the selection', exact: true }),
      )
      .toBeVisible();
    expect(
      (await studio.getByRole('textbox', { name: 'Amazon color', exact: true }).findElement())
        .closest('[aria-current]')
        ?.getAttribute('aria-current'),
    ).toBe('true');
  });
});

test('a single line opens Chart color when its stroke is clicked', async () => {
  // The line draws in from the left, and its middle isn't there to click until it has.
  await emulateReducedMotion();
  const studio = await renderStudio({ project: singleLineProject() });
  const colors = sectionHead(studio, 'Colors One color');
  if ((await colors.findElement()).getAttribute('aria-expanded') === 'true') await colors.click();
  const chart = preview(studio);
  const line = await chart.getByLabelText(/line with 2 data points/i).findElement();
  const bounds = line.getBoundingClientRect();
  const area = chart.element().getBoundingClientRect();
  await chart.click({
    position: {
      x: bounds.left + bounds.width / 2 - area.left,
      y: bounds.top + bounds.height / 2 - area.top,
    },
  });
  await expect
    .element(studio.getByRole('textbox', { name: 'Chart color', exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio
        .getByRole('heading', { name: /^Colors/ })
        .getByRole('button', { name: 'Clear the selection' }),
    )
    .toBeVisible();
});
