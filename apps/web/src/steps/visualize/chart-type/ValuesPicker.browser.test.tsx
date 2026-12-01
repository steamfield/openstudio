/** Several Values through the real Columns controls, recipe list and chart canvas. */
import { expect, test } from 'vitest';
import { goToStep, goToTab, importData } from '../../../test/data-step';
import { recipeSteps } from '../../../test/recipe-controls';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';

const companies = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];
const wide =
  'year,Apple,Microsoft,Alphabet,Amazon,Meta\n2023-01-01,383,212,307,575,135\n2024-01-01,391,245,350,638,164';
const help = 'Choose several columns to draw one series for each.';

function values(studio: Studio) {
  return studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /(^|\s)Values(?:, \d+ columns?)?$/ });
}

async function openLine() {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, wide);
  await goToTab(studio, 'Chart type');
  await expect
    .element(
      studio
        .getByRole('grid', { name: 'Lines and areas' })
        .getByRole('row', { name: 'Line', exact: true }),
    )
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(values(studio)).toHaveTextContent('Apple');
  return studio;
}

async function toggleCompanies(studio: Studio, added = companies.slice(1)) {
  await values(studio).click();
  const list = studio.getByRole('listbox', { name: 'Values', exact: true });
  await expect.element(list).toHaveAttribute('aria-multiselectable', 'true');
  for (const company of added) {
    const option = list.getByRole('option', { name: company, exact: true });
    const checked = (await option.findElement()).getAttribute('aria-selected') === 'true';
    await option.click();
    await expect.element(option).toHaveAttribute('aria-selected', String(!checked));
  }
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(list).not.toBeInTheDocument();
}

async function expectLines(studio: Studio, names: readonly string[]) {
  const lines = preview(studio).getByLabelText(/^(?:.*: line|Line) with \d+ data points$/);
  await expect
    .poll(() =>
      lines
        .elements()
        .map((line) => line.getAttribute('aria-label'))
        .sort(),
    )
    .toEqual(names.map((name) => `${name}: line with 2 data points`).sort());
}

async function expectChecked(studio: Studio, selected: readonly string[]) {
  await values(studio).click();
  const options = studio.getByRole('listbox', { name: 'Values', exact: true }).getByRole('option');
  await expect.element(options).toHaveLength(companies.length);
  for (const [index, company] of companies.entries()) {
    await expect.element(options.nth(index)).toHaveAccessibleName(company);
    await expect
      .element(options.nth(index))
      .toHaveAttribute('aria-selected', String(selected.includes(company)));
  }
  await studio.userEvent.keyboard('{Escape}');
}

test('tick five companies in Values on a Line and five lines draw in one undo step with its label', async () => {
  const studio = await openLine();
  await toggleCompanies(studio, companies.slice(1, 4));
  await expectLines(studio, companies.slice(0, 4));
  const four = await readDocument(studio);
  await toggleCompanies(studio, ['Meta']);
  await expectLines(studio, companies);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Show Apple, Microsoft, Alphabet, Amazon and Meta as values');
  await undo.click();
  await expectLines(studio, companies.slice(0, 4));
  await expectChecked(studio, companies.slice(0, 4));
  expect(await readDocument(studio)).toEqual(four);
});

test('Redo after undoing the fifth Value draws five lines with all five checked', async () => {
  const studio = await openLine();
  await toggleCompanies(studio);
  await expectLines(studio, companies);
  const five = await readDocument(studio);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectLines(studio, companies.slice(0, 4));
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expectLines(studio, companies);
  await expectChecked(studio, companies);
  expect(await readDocument(studio)).toEqual(five);
});

test('the Data step lists five stacked columns under "Managed in Columns" with no Remove', async () => {
  const studio = await openLine();
  await toggleCompanies(studio);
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

test('untick Meta and four lines draw, keeping the other four companies checked', async () => {
  const studio = await openLine();
  await toggleCompanies(studio);
  await expectLines(studio, companies);
  await toggleCompanies(studio, ['Meta']);
  await expectLines(studio, companies.slice(0, 4));
  await expectChecked(studio, companies.slice(0, 4));
  await goToStep(studio, 'Data');
  const steps = recipeSteps(studio).getByRole('listitem');
  await expect.element(steps).toHaveLength(1);
  await expect
    .element(steps.getByText('Stacked 4 columns into Series / Value', { exact: true }))
    .toBeVisible();
  await expect
    .element(steps.getByText('Stack · Managed in Columns', { exact: true }))
    .toBeVisible();
});

test('the small multiples switch under Group by shows one panel per company and Undo restores one panel', async () => {
  const studio = await openLine();
  await toggleCompanies(studio);
  await expectLines(studio, companies);
  const chart = preview(studio).getByRole('img', { name: /^Line chart showing/ });
  await expect.element(chart).not.toHaveAccessibleName(/Faceted into/);
  const before = await readDocument(studio);
  const panel = studio.getByRole('tabpanel');
  const toggle = panel.getByRole('switch', { name: 'Small multiples', exact: true });
  await expect.element(toggle).not.toBeChecked();
  (await toggle.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(toggle).toBeChecked();
  await expect.element(chart).toHaveAccessibleName(/Faceted into 5 panels by Series\.$/);
  for (const company of companies)
    await expect.element(chart.getByText(company, { exact: true }).first()).toBeVisible();
  await expectLines(studio, companies);
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Split into small multiples');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(toggle).not.toBeChecked();
  await expect.element(chart).not.toHaveAccessibleName(/Faceted into/);
  await expectLines(studio, companies);
  expect(await readDocument(studio)).toEqual(before);
});

test('Pie with five Values and the switch on draws five pies', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(
    studio,
    wide
      .replace('year,', 'Period,')
      .replace('2023-01-01', 'Previous')
      .replace('2024-01-01', 'Current'),
  );
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Parts of a whole' })
    .getByRole('row', { name: 'Pie', exact: true })
    .click();
  const toggle = studio
    .getByRole('tabpanel')
    .getByRole('switch', { name: 'Small multiples', exact: true });
  await expect.element(toggle).not.toBeChecked();
  await toggleCompanies(studio);
  await expect.element(toggle).toBeChecked();
  await expect.element(studio.getByRole('tabpanel').getByRole('alert')).not.toBeInTheDocument();
  const chart = preview(studio).getByRole('img', { name: /^Pie chart showing/ });
  await expect.element(chart).toHaveAccessibleName(/Faceted into 5 panels by Series\.$/);
  for (const company of companies)
    await expect.element(chart.getByText(company, { exact: true })).toBeVisible();
  const observations = [
    ['Apple', 'Previous', 383],
    ['Microsoft', 'Previous', 212],
    ['Alphabet', 'Previous', 307],
    ['Amazon', 'Previous', 575],
    ['Meta', 'Previous', 135],
    ['Apple', 'Current', 391],
    ['Microsoft', 'Current', 245],
    ['Alphabet', 'Current', 350],
    ['Amazon', 'Current', 638],
    ['Meta', 'Current', 164],
  ];
  expect(
    (await readDocument(studio)).data.map((row) => [row.Series, row.Period, row.Value]),
  ).toEqual(observations);
  const slices = preview(studio).getByLabelText(/^(Previous|Current): /);
  await expect
    .poll(() =>
      slices
        .elements()
        .map((slice) => slice.getAttribute('aria-label')?.replace(/ \([^)]*\)$/, ''))
        .sort(),
    )
    .toEqual(observations.map(([, period, value]) => `${period}: ${value}`).sort());
});

test('Values help text and the multi-select checked state read back after leaving and returning to the tab', async () => {
  const studio = await openLine();
  await expect.element(values(studio)).toHaveAccessibleDescription(help);
  await toggleCompanies(studio, ['Microsoft', 'Amazon']);
  const selected = ['Apple', 'Microsoft', 'Amazon'];
  await expectChecked(studio, selected);
  await goToTab(studio, 'Refine');
  await goToStep(studio, 'Data');
  await goToTab(studio, 'Chart type');
  await expect.element(values(studio)).toHaveAccessibleDescription(help);
  await expectChecked(studio, selected);
  await expectLines(studio, selected);
});

test('Small multiples also splits an existing Group by with one Values column; switching off combines it', async () => {
  const studio = await renderStudio({ hash: '#/visualize/chart-type' });
  const before = await readDocument(studio);
  const chart = preview(studio).getByRole('img', { name: /^Line chart showing/ });
  await expect.element(chart).not.toHaveAccessibleName(/Faceted into/);
  const toggle = studio
    .getByRole('tabpanel')
    .getByRole('switch', { name: 'Small multiples', exact: true });
  await expect.element(toggle).not.toBeChecked();
  (await toggle.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(toggle).toBeChecked();
  await expect.element(chart).toHaveAccessibleName(/Faceted into 5 panels by company\.$/);
  await studio.userEvent.keyboard(' ');
  await expect.element(toggle).not.toBeChecked();
  await expect.element(chart).not.toHaveAccessibleName(/Faceted into/);
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Combine small multiples');
  expect(await readDocument(studio)).toEqual(before);
});
