/** Empty selections and refused Values edits through the real app. */

import { chartOf } from '@openstudio/core/spec-kind';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { choose, goToStep, goToTab, importData } from '../../../test/data-step';
import { recipeSteps } from '../../../test/recipe-controls';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';

const companies = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];
const wide =
  'year,Apple,Microsoft,Alphabet,Amazon,Meta\n2023-01-01,383,212,307,575,135\n2024-01-01,391,245,350,638,164';

/** Reaches a Columns-owned stack by selecting every company in the wide table. */
async function openFiveValues() {
  const studio = await renderStudio();
  await importData(studio, wide);
  await goToTab(studio, 'Chart type');
  const original = await readDocument(studio);
  await studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /Values$/ })
    .click();
  for (const company of companies.slice(1))
    await studio
      .getByRole('listbox', { name: 'Values', exact: true })
      .getByRole('option', { name: company, exact: true })
      .click();
  await studio.userEvent.keyboard('{Escape}');
  await expectSeries(studio, 'line');
  return { studio, original };
}

/** Checks the entire set of drawn series, including the mark used for each. */
async function expectSeries(studio: Studio, mark: 'line' | 'area') {
  const series = preview(studio).getByLabelText(/^.*: (?:line|area) with \d+ data points$/);
  await expect
    .poll(() =>
      series
        .elements()
        .map((series) => series.getAttribute('aria-label'))
        .sort(),
    )
    .toEqual(
      companies
        .flatMap((company) =>
          (mark === 'area' ? ['area', 'line'] : ['line']).map(
            (shape) => `${company}: ${shape} with 2 data points`,
          ),
        )
        .sort(),
    );
}

test('MultiSelect summarizes two, one and no choices and toggles with the keyboard', async () => {
  const studio = await renderStudio({ hash: '#/specimen' });
  const section = studio.getByRole('region', { name: 'MultiSelect', exact: true });
  const trigger = section.getByRole('button', { name: /Values$/ });
  await expect.element(trigger).toHaveTextContent('Apple, Microsoft and 1 more');
  await trigger.click();
  const list = studio.getByRole('listbox', { name: 'Values', exact: true });
  await expect.element(list.getByRole('option')).toHaveLength(5);
  await list.getByRole('option', { name: 'Alphabet', exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(trigger).toHaveFocus();
  await expect.element(trigger).toHaveTextContent('Apple, Microsoft');
  await trigger.click();
  (await list.getByRole('option', { name: 'Microsoft', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard(' {Escape}');
  await expect.element(trigger).toHaveTextContent('Apple');
  await trigger.click();
  await list.getByRole('option', { name: 'Apple', exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(trigger).toHaveTextContent('None');
  await expect
    .element(section.getByRole('status', { name: 'Values value', exact: true }))
    .toHaveTextContent('none');
});

test('Values replaces a column while Group by is set and becomes a multi-select when Group by is cleared', async () => {
  const studio = await renderStudio();
  await importData(studio, JSON.stringify(rates));
  await goToTab(studio, 'Chart type');
  const before = await readDocument(studio);
  await choose(studio, 'Values', 'Revenue');
  expect(chartOf(await readDocument(studio))?.encoding).toEqual({
    ...chartOf(before)?.encoding,
    y: { field: 'Revenue', type: 'quantitative' },
  });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show Revenue as values');
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
  await choose(studio, 'Group by', 'None');
  await studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /Values$/ })
    .click();
  await expect
    .element(studio.getByRole('listbox', { name: 'Values', exact: true }))
    .toHaveAttribute('aria-multiselectable', 'true');
});

test('a suggested Area keeps all five Values and the one managed Columns stack', async () => {
  const { studio } = await openFiveValues();
  await studio
    .getByRole('grid', { name: 'Suggested for your data', exact: true })
    .getByRole('row', { name: 'Area', exact: true })
    .click();
  await expectSeries(studio, 'area');
  await expect.element(studio.getByRole('tabpanel').getByRole('alert')).not.toBeInTheDocument();
  await goToStep(studio, 'Data');
  const steps = recipeSteps(studio).getByRole('listitem');
  await expect.element(steps).toHaveLength(1);
  await expect
    .element(steps.getByText('Stacked 5 columns into Series / Value', { exact: true }))
    .toBeVisible();
  await expect
    .element(steps.getByText('Stack · Managed in Columns', { exact: true }))
    .toBeVisible();
  await expect.element(steps.getByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
});

test('Scatter stays available after stacking five Values and builds from the original columns', async () => {
  const { studio, original } = await openFiveValues();
  const scatter = studio
    .getByRole('grid', { name: 'Correlation', exact: true })
    .getByRole('row', { name: 'Scatter', exact: true });
  await expect.element(scatter).not.toHaveAttribute('aria-disabled', 'true');
  await scatter.click();
  await expect.element(scatter).toHaveAttribute('aria-selected', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Scatter plot showing/ }))
    .toBeVisible();
  const after = await readDocument(studio);
  expect(chartOf(after)?.encoding).toEqual({
    ...(chartOf(original)?.encoding.key ? { key: chartOf(original)?.encoding.key } : {}),
    x: { field: 'Apple', type: 'quantitative' },
    y: { field: 'Microsoft', type: 'quantitative' },
  });
  expect(after.data).toEqual(original.data);
});

test('unticking the last Values column reports the refusal and keeps the chart and checked state', async () => {
  const studio = await renderStudio();
  await importData(studio, 'year,Apple,Microsoft\n2023-01-01,383,212\n2024-01-01,391,245');
  await goToTab(studio, 'Chart type');
  const before = await readDocument(studio);
  await studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /Values$/ })
    .click();
  const apple = studio
    .getByRole('listbox', { name: 'Values', exact: true })
    .getByRole('option', { name: 'Apple', exact: true });
  await expect.element(apple).toHaveAttribute('aria-selected', 'true');
  await apple.click();
  await expect.element(apple).toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('tabpanel').getByRole('alert'))
    .toHaveTextContent('Line charts need Values.');
  expect(await readDocument(studio)).toEqual(before);
});
