import { expect, onTestFinished, test, vi } from 'vitest';
import { applyButton, choose, goToStep, recipe, showData } from '../test/data-step';
import { documentTrigger, SAMPLE_TITLE, typeDocumentName } from '../test/document-menu';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function preview(studio: Studio) {
  return studio.getByRole('region', { name: 'Chart preview', exact: true });
}

function details(studio: Studio) {
  return studio.getByRole('region', { name: 'Observation details', exact: true });
}

function yearSelect(studio: Studio) {
  return studio.getByRole('button', { name: /Preview through year$/ });
}

async function pinObservation(studio: Studio) {
  const pinned = details(studio).getByRole('heading', { name: 'Pinned evidence' });
  // The chart's keyboard reader carries the chart's alt text, as do the SVG and its title inside
  // it, so the reader is the first of them. Keys go to the frame that has focus and parallel test
  // files take it in turn, so the reader is focused in the same call that types, and the press
  // repeats until the evidence is pinned.
  const reader = preview(studio)
    .getByLabelText(`Line chart showing ${SAMPLE_TITLE}`, { exact: false })
    .first();
  await vi.waitFor(
    async () => {
      window.focus();
      await studio.userEvent.type(reader, '{ArrowRight}{Enter}');
      expect(pinned.query()).not.toBeNull();
    },
    { timeout: 10_000, interval: 200 },
  );
  await expect.element(pinned).toBeVisible();
}

test('the chart SVG and pinned evidence survive a trip through Data, Publish and Visualize', async () => {
  const studio = await renderStudio();
  await pinObservation(studio);
  const title = preview(studio).getByText(SAMPLE_TITLE, { exact: true });
  const chart = (await title.findElement()).closest('svg');
  expect(chart).toBeInstanceOf(SVGSVGElement);

  const steps = studio.getByRole('navigation', { name: 'Steps' });
  const data = steps.getByRole('link', { name: 'Data', exact: true });
  await data.click();
  await expect.element(data).toHaveAttribute('aria-current', 'step');
  await expect.element(preview(studio)).not.toBeInTheDocument();
  expect(chart?.isConnected, 'The original chart SVG stays connected on Data').toBe(true);

  for (const name of [/^Publish(, \d+ checks?)?$/, /^Visualize$/]) {
    const link = steps.getByRole('link', { name });
    await link.click();
    await expect.element(link).toHaveAttribute('aria-current', 'step');
    await expect.element(title).toBeVisible();
    expect(chart?.isConnected, 'The original chart SVG stays connected').toBe(true);
    expect(
      (await title.findElement()).closest('svg'),
      'The visible chart uses the original SVG',
    ).toBe(chart);
    await expect
      .element(details(studio).getByRole('heading', { name: 'Pinned evidence' }))
      .toBeVisible();
  }
});

test('Close observation details clears the pinned evidence', async () => {
  const studio = await renderStudio();
  await pinObservation(studio);

  const close = details(studio).getByRole('button', { name: 'Close observation details' });
  await close.click();
  await expect.element(close).not.toBeInTheDocument();
  await expect
    .element(details(studio).getByRole('heading', { name: 'Inspect the evidence' }))
    .toBeVisible();
});

test('Escape dismisses keyboard-pinned evidence that shows the exact source values', async () => {
  const studio = await renderStudio();
  await pinObservation(studio);
  await expect.element(details(studio).getByText('280', { exact: true })).toBeVisible();
  await expect.element(details(studio).getByText('Amazon', { exact: true })).toBeVisible();

  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(details(studio).getByRole('heading', { name: 'Inspect the evidence' }))
    .toBeVisible();
  await expect.element(details(studio).getByText('280', { exact: true })).not.toBeInTheDocument();
});

test('filtering out a pinned observation in Data removes its details', async () => {
  const studio = await renderStudio();
  await pinObservation(studio);
  const observation = details(studio);
  const company = observation.getByText('Amazon', { exact: true });
  const revenue = observation.getByText('280', { exact: true });
  await expect.element(company).toBeVisible();
  await expect.element(revenue).toBeVisible();

  await showData(studio, 'Prepared data');
  const prepared = studio.getByRole('region', { name: 'Data', exact: true }).getByRole('table');
  const pinnedRow = prepared.getByRole('row', { name: '2019-01-01 280 Amazon', exact: true });
  await expect.element(pinnedRow).toBeVisible();
  await choose(studio, 'Filter field', 'company', recipe(studio));
  await choose(studio, 'Keep value', 'Apple', recipe(studio));
  await applyButton(studio).click();
  await expect
    .element(studio.getByText('6 prepared rows. Edit Source data to change values.'))
    .toBeVisible();
  await expect.element(pinnedRow).not.toBeInTheDocument();
  await goToStep(studio, 'Visualize');

  await expect
    .element(observation.getByRole('heading', { name: 'Inspect the evidence' }))
    .toBeVisible();
  await expect.element(company).not.toBeInTheDocument();
  await expect.element(revenue).not.toBeInTheDocument();
});

test('a preview width preset updates the width field and the chart paper', async () => {
  const studio = await renderStudio();
  const phone = studio.getByRole('radiogroup', { name: 'Preview width' });
  await phone.getByText('Phone', { exact: true }).click();
  await expect.element(phone.getByRole('radio', { name: 'Phone' })).toBeChecked();
  await expect.element(studio.getByRole('textbox', { name: 'Width in pixels' })).toHaveValue('320');
  const paper = await preview(studio).findElement();
  await expect.poll(() => paper.getBoundingClientRect().width).toBe(320);
});

test('a custom pixel width sizes the chart paper and clears the selected preset', async () => {
  const studio = await renderStudio();
  const field = studio.getByRole('textbox', { name: 'Width in pixels' });
  await field.fill('500');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(field).toHaveValue('500');
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Preview width' })
        .getByRole('radio', { checked: true }),
    )
    .not.toBeInTheDocument();
  const paper = await preview(studio).findElement();
  await expect.poll(() => paper.getBoundingClientRect().width).toBe(500);
});

async function choose2021(studio: Studio) {
  await yearSelect(studio).click();
  await studio.getByRole('listbox').getByRole('option', { name: '2021', exact: true }).click();
}

test('Preview through 2021 filters the chart and labels the preview', async () => {
  const studio = await renderStudio();
  const chart = preview(studio);
  const lastValue = chart.getByText('$638', { exact: true });
  await expect.element(lastValue).toBeVisible();

  await choose2021(studio);
  await expect.element(chart.getByText(/Preview through 2021/)).toBeVisible();
  await expect.element(lastValue).not.toBeInTheDocument();
  await expect.element(chart.getByText('$470', { exact: true })).toBeVisible();
  await expect.element(yearSelect(studio)).toHaveTextContent('2021');
});

test('editing chart elements clears the year filter', async () => {
  const studio = await renderStudio();
  await choose2021(studio);
  await expect.element(preview(studio).getByText(/Preview through 2021/)).toBeVisible();

  const toggle = studio.getByRole('switch', { name: 'Edit chart elements', exact: true });
  (await toggle.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(toggle).toBeChecked();
  await expect.element(preview(studio).getByText(/Preview through/)).not.toBeInTheDocument();
  await expect.element(yearSelect(studio)).toHaveTextContent('2024');
});

test('a draw failure offers Undo last change, which restores the previous title and clears the error', async () => {
  const studio = await renderStudio();
  await expect.element(preview(studio).getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await typeDocumentName(studio, 'Revenue leaders');

  // Fail an SVG draw after the edit, at the renderer's browser boundary.
  const createElementNS = document.createElementNS.bind(document);
  const draw = vi
    .spyOn(document, 'createElementNS')
    .mockImplementation((namespace, name, options) => {
      if (namespace === 'http://www.w3.org/2000/svg' && name === 'text')
        throw new Error('The browser could not draw chart text.');
      return createElementNS(namespace, name, options);
    });
  onTestFinished(() => {
    draw.mockRestore();
  });
  await documentTrigger(studio).click({ force: true });
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName('Revenue leaders, document menu');

  const error = preview(studio).getByRole('alert');
  await expect.element(error.getByText('The chart could not be drawn')).toBeVisible();
  await expect.element(error.getByText('The browser could not draw chart text.')).toBeVisible();
  draw.mockRestore();
  await error.getByRole('button', { name: 'Undo last change', exact: true }).click();
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
  await expect.element(preview(studio).getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await expect
    .element(preview(studio).getByText('The chart could not be drawn'))
    .not.toBeInTheDocument();
});
