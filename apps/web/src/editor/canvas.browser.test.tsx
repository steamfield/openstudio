import { expect, onTestFinished, test, vi } from 'vitest';
import { choose2021, details, pinObservation, yearSelect } from '../test/canvas-step';
import {
  applyButton,
  choose,
  goToStep,
  goToTab,
  openPublishedData,
  preparedRows,
  recipe,
  showData,
} from '../test/data-step';
import {
  captureProjectDownload,
  documentTrigger,
  SAMPLE_TITLE,
  typeDocumentName,
} from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { preview as stepPreview } from '../test/visualize-step';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

function preview(studio: Studio) {
  return studio.getByRole('region', { name: 'Chart preview', exact: true });
}

test('the chart SVG and pinned evidence survive Publish to Data to Publish', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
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

  for (const name of [/^Publish(, \d+ checks?)?$/]) {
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
  const studio = await renderStudio({ hash: '#/publish' });
  await pinObservation(studio);

  const close = details(studio).getByRole('button', { name: 'Close observation details' });
  await close.click();
  await expect.element(close).not.toBeInTheDocument();
  await expect
    .element(details(studio).getByRole('heading', { name: 'Inspect the evidence' }))
    .toBeVisible();
});

test('Escape dismisses keyboard-pinned evidence that shows the exact source values', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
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
  const studio = await renderStudio({ hash: '#/publish' });
  await pinObservation(studio);
  const observation = details(studio);
  const company = observation.getByText('Amazon', { exact: true });
  const revenue = observation.getByText('280', { exact: true });
  await expect.element(company).toBeVisible();
  await expect.element(revenue).toBeVisible();

  await showData(studio, 'Prepared data');
  await expect.poll(() => preparedRows(studio)).toContain('2019-01-01 280 Amazon');
  await choose(studio, 'Filter field', 'company', recipe(studio));
  await choose(studio, 'Keep value', 'Apple', recipe(studio));
  await applyButton(studio).click();
  await expect
    .element(studio.getByText('6 prepared rows. Edit Source data to change values.'))
    .toBeVisible();
  await expect
    .poll(() => preparedRows(studio))
    .toEqual([
      '2019-01-01 268 Apple',
      '2020-01-01 296 Apple',
      '2021-01-01 378 Apple',
      '2022-01-01 387 Apple',
      '2023-01-01 387 Apple',
      '2024-01-01 396 Apple',
    ]);
  await goToStep(studio, 'Publish');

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

test('a Phone round trip restores the Tablet drawing, its last year label included', async () => {
  const studio = await renderStudio();
  const widths = studio.getByRole('radiogroup', { name: 'Preview width' });
  const paper = await preview(studio).findElement();
  const viewBox = () => paper.querySelector('svg')?.getAttribute('viewBox');
  await expect.element(widths.getByRole('radio', { name: 'Tablet' })).toBeChecked();
  await expect.poll(viewBox).toMatch(/^0 0 768 [\d.]+$/);
  const tablet = viewBox();
  await widths.getByText('Phone', { exact: true }).click();
  await expect.poll(viewBox).toMatch(/^0 0 320 [\d.]+$/);
  await widths.getByText('Tablet', { exact: true }).click();
  await expect.poll(viewBox).toBe(tablet);
  await expect.element(preview(studio).getByText('2024', { exact: true })).toBeVisible();
});

test('Preview through 2021 filters the chart and labels the preview', async () => {
  const studio = await renderStudio();
  const chart = preview(studio);
  const lastValue = chart.getByText('$638', { exact: true });
  await expect.element(lastValue).toBeVisible();
  await expect
    .element(yearSelect(studio))
    .toHaveAccessibleDescription(
      'Preview and image exports follow this year. Your complete dataset stays in the document.',
    );

  await choose2021(studio);
  await expect.element(chart.getByText(/Preview through 2021/)).toBeVisible();
  await expect.element(lastValue).not.toBeInTheDocument();
  await expect.element(chart.getByText('$470', { exact: true })).toBeVisible();
  await expect.element(yearSelect(studio)).toHaveTextContent('2021');
});

/** The revenue sample as its CSV download writes it: every company and year. */
const REVENUE_CSV = [
  'year,revenue,company',
  '2019-01-01,280,Amazon',
  '2020-01-01,386,Amazon',
  '2021-01-01,470,Amazon',
  '2022-01-01,514,Amazon',
  '2023-01-01,574,Amazon',
  '2024-01-01,638,Amazon',
  '2019-01-01,268,Apple',
  '2020-01-01,296,Apple',
  '2021-01-01,378,Apple',
  '2022-01-01,387,Apple',
  '2023-01-01,387,Apple',
  '2024-01-01,396,Apple',
  '2019-01-01,161,Alphabet',
  '2020-01-01,182,Alphabet',
  '2021-01-01,257,Alphabet',
  '2022-01-01,283,Alphabet',
  '2023-01-01,307,Alphabet',
  '2024-01-01,350,Alphabet',
  '2019-01-01,135,Microsoft',
  '2020-01-01,153,Microsoft',
  '2021-01-01,185,Microsoft',
  '2022-01-01,204,Microsoft',
  '2023-01-01,228,Microsoft',
  '2024-01-01,262,Microsoft',
  '2019-01-01,71,Meta',
  '2020-01-01,86,Meta',
  '2021-01-01,118,Meta',
  '2022-01-01,117,Meta',
  '2023-01-01,135,Meta',
  '2024-01-01,164,Meta',
].join('\n');

test('Preview through 2021 leaves every year in the downloaded CSV', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await choose2021(studio);
  await expect.element(yearSelect(studio)).toHaveTextContent('2021');
  const files = captureProjectDownload();
  await openPublishedData(studio);
  await studio.getByRole('button', { name: 'Download data', exact: true }).click();
  await expect.poll(() => files.length).toBe(1);
  expect(await files[0].text).toBe(REVENUE_CSV);
});

test('entering Annotate clears the year filter', async () => {
  const studio = await renderStudio();
  await choose2021(studio);
  await expect.element(preview(studio).getByText(/Preview through 2021/)).toBeVisible();
  await goToTab(studio, 'Annotate');
  await expect.element(preview(studio).getByText(/Preview through/)).not.toBeInTheDocument();
  await expect.element(yearSelect(studio)).not.toBeInTheDocument();
  await goToTab(studio, 'Refine');
  await expect.element(yearSelect(studio)).toHaveTextContent('2024');
});

function blockChartText(message = 'The browser could not draw chart text.') {
  const createElementNS = document.createElementNS.bind(document);
  const draw = vi
    .spyOn(document, 'createElementNS')
    .mockImplementation((namespace, name, options) => {
      if (namespace === 'http://www.w3.org/2000/svg' && name === 'text') throw new Error(message);
      return createElementNS(namespace, name, options);
    });
  onTestFinished(() => {
    draw.mockRestore();
  });
  return () => draw.mockRestore();
}

test('a failed dark redraw offers Undo without showing the browser exception', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const paper = preview(studio);
  await expect.element(paper.getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  const restore = blockChartText("Failed to execute 'createElementNS' on 'Document'.");
  const group = studio.getByRole('radiogroup', { name: 'Dark mode' });
  await group.getByText('Dark', { exact: true }).click();
  const error = paper.getByRole('alert');
  await expect.element(error.getByText('The chart could not be drawn')).toBeVisible();
  expect((await error.findElement()).textContent).not.toMatch(/createElementNS|Failed to execute/);
  restore();
  await error.getByRole('button', { name: 'Undo last change', exact: true }).click();
  await expect.element(group.getByRole('radio', { name: 'Light', exact: true })).toBeChecked();
  await expect.element(paper.getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await expect.element(error).not.toBeInTheDocument();
});

test('fixing a failed first draw keeps the editor open throughout recovery', async () => {
  const restore = blockChartText();
  const studio = await renderStudio();
  const error = preview(studio).getByRole('alert');
  await expect
    .element(
      error.getByText('The chart engine stopped after your last change. Your data is unchanged.'),
    )
    .toBeVisible();
  restore();

  const opening = studio.getByRole('status', { name: 'Opening chart' });
  const interruptions: string[] = [];
  const changes = new MutationObserver(() => {
    const status = opening.query();
    if (status) interruptions.push(status.textContent ?? '');
  });
  changes.observe(document.body, { childList: true, subtree: true });
  onTestFinished(() => changes.disconnect());
  await typeDocumentName(studio, 'Recovered revenue');
  await documentTrigger(studio).click({ force: true });
  await expect
    .element(preview(studio).getByText('Recovered revenue', { exact: true }))
    .toBeVisible();
  await expect.element(error).not.toBeInTheDocument();
  expect(interruptions).toEqual([]);
});

test('a draw failure offers Undo last change, which restores the previous title and clears the error', async () => {
  const studio = await renderStudio();
  await expect.element(preview(studio).getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await typeDocumentName(studio, 'Revenue leaders');

  // Fail an SVG draw after the edit, at the renderer's browser boundary.
  const restore = blockChartText();
  await documentTrigger(studio).click({ force: true });
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName('Revenue leaders, document menu');

  const error = preview(studio).getByRole('alert');
  await expect.element(error.getByText('The chart could not be drawn')).toBeVisible();
  await expect
    .element(
      error.getByText('The chart engine stopped after your last change. Your data is unchanged.'),
    )
    .toBeVisible();
  restore();
  await error.getByRole('button', { name: 'Undo last change', exact: true }).click();
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
  await expect.element(preview(studio).getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await expect
    .element(preview(studio).getByText('The chart could not be drawn'))
    .not.toBeInTheDocument();
});

test('a hidden canvas does not remount when the route changes from Annotate to Data', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const title = stepPreview(studio).getByText(SAMPLE_TITLE, { exact: true });
  await expect.element(title).toBeVisible();
  const chart = (await title.findElement()).closest('svg');
  expect(chart).toBeInstanceOf(SVGSVGElement);

  await goToStep(studio, 'Data');
  await expect.element(stepPreview(studio)).not.toBeInTheDocument();
  expect(chart?.isConnected).toBe(true);

  await goToStep(studio, 'Visualize');
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(title).toBeVisible();
  expect((await title.findElement()).closest('svg')).toBe(chart);
});

test('the same SVG node stays connected from Refine to Annotate', async () => {
  const studio = await renderStudio();
  const title = stepPreview(studio).getByText(SAMPLE_TITLE, { exact: true });
  await expect.element(title).toBeVisible();
  const svg = (await title.findElement()).closest('svg');
  await goToTab(studio, 'Annotate');
  expect((await title.findElement()).closest('svg')).toBe(svg);
  expect(svg?.isConnected).toBe(true);
});

test('returning to Publish after Refine clears pins from the replaced reader', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await pinObservation(studio);
  await expect.element(details(studio).getByText('Amazon', { exact: true })).toBeVisible();
  await goToTab(studio, 'Refine');
  await goToStep(studio, 'Publish');
  await expect
    .element(details(studio).getByRole('heading', { name: 'Inspect the evidence', exact: true }))
    .toBeVisible();
  await expect
    .element(details(studio).getByText('Amazon', { exact: true }))
    .not.toBeInTheDocument();
  await pinObservation(studio);
  await expect.element(details(studio).getByText('Amazon', { exact: true })).toBeVisible();
});
