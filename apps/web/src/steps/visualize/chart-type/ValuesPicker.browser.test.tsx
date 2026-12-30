/** Several Values through the real Columns controls, recipe list and chart canvas. */

import { chartOf } from '@openstudio/core/spec-kind';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { describe, expect, test } from 'vitest';
import { parseAppRoute } from '../../../app/routes';
import { clickOnlyLine } from '../../../test/canvas-step';
import { holdChartLock } from '../../../test/chart-lock';
import { choose, columnButton, goToStep, goToTab, importData } from '../../../test/data-step';
import { recipeSteps } from '../../../test/recipe-controls';
import { emulateReducedMotion } from '../../../test/reduced-motion';
import { renderStudio } from '../../../test/studio';
import { companies, values, wide } from '../../../test/values-picker';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';

const help = 'Choose several columns to draw one series for each.';

const states = 'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421';
const compare = 'Compare 2023 and 2024 in Grouped bar';

/** Reads all the plotted observations, including each series name when grouped. */
function stateBars(studio: Studio) {
  return preview(studio)
    .getByLabelText(/^(Maryland|Utah)[,:]/)
    .elements()
    .map((bar) => bar.getAttribute('aria-label'))
    .sort();
}

test('Refine names the plotted value and offers the other year for comparison', async () => {
  const studio = await renderStudio();
  await importData(studio, states);
  await goToTab(studio, 'Refine');
  const single = studio.getByText('Showing 2023', { exact: true });
  await expect.element(single).toBeVisible();
  await studio.getByRole('button', { name: compare, exact: true }).click();
  await expect
    .poll(() => stateBars(studio))
    .toEqual([
      'Maryland, 2023: 98.5k',
      'Maryland, 2024: 101.7k',
      'Utah, 2023: 91.8k',
      'Utah, 2024: 93.4k',
    ]);
  await expect.element(single).not.toBeInTheDocument();
});

test('adding a second value with the only line selected stays on Chart type with the list open', async () => {
  await emulateReducedMotion();
  const studio = await renderStudio();
  await importData(studio, 'Year,Bus,Rail\n2023-01-01,120,80\n2024-01-01,140,95');
  await goToTab(studio, 'Refine');
  await clickOnlyLine(studio);
  await expect
    .element(studio.getByRole('textbox', { name: 'Chart color', exact: true }))
    .toBeVisible();
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /Values$/ })
    .click();
  const list = studio.getByRole('listbox', { name: 'Values', exact: true });
  await list.getByRole('option', { name: 'Rail', exact: true }).click();
  await expect
    .element(preview(studio).getByLabelText('Rail: line with 2 data points', { exact: true }))
    .toBeInTheDocument();
  await expect
    .element(studio.getByRole('tab', { name: 'Chart type', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(list).toBeVisible();
  await expect
    .element(list.getByRole('option', { name: 'Rail', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
});

const rides = 'Month,Bus,Rail\nJan,120,80\nFeb,140,95';
const compareRides = 'Compare Bus and Rail in Grouped column';

/** Reads every plotted month, including each series name when grouped. */
function monthBars(studio: Studio) {
  return preview(studio)
    .getByLabelText(/^(Jan|Feb)[,:]/)
    .elements()
    .map((bar) => bar.getAttribute('aria-label'))
    .sort();
}

/** Imports `rows`, which open as columns, and goes to Refine through the step link. */
async function refineColumns(rows: string) {
  const studio = await renderStudio();
  await importData(studio, rows);
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: 'Column', exact: true })
    .click();
  await goToTab(studio, 'Refine');
  await expect
    .element(studio.getByRole('heading').getByRole('button', { name: /^Bars Spacing/ }))
    .toBeVisible();
  return studio;
}

/** Refine's line naming a plotted column, whichever one it names. */
function showing(studio: Studio) {
  return studio.getByRole('tabpanel').getByText(/^Showing /);
}

describe('the plotted value in Refine', () => {
  test('the Visualize step link reaches the plotted value on both tabs, following a change from Bus to Rail', async () => {
    const studio = await renderStudio();
    await importData(studio, rides);
    await goToStep(studio, 'Visualize');
    // A new chart opens on Chart type, where Values and the comparison say the same thing.
    await expect.element(values(studio)).toHaveTextContent('Bus');
    await expect
      .element(studio.getByRole('button', { name: /^Compare Bus and Rail in / }))
      .toBeVisible();
    await goToTab(studio, 'Refine');
    await expect.element(showing(studio)).toMatchTextContent(/^Showing Bus$/);
    await goToTab(studio, 'Chart type');
    await choose(studio, 'Values', 'Rail');
    await goToTab(studio, 'Refine');
    await expect.element(showing(studio)).toMatchTextContent(/^Showing Rail$/);
    // The step link returns to the tab the author left, Refine.
    await goToStep(studio, 'Data');
    await goToStep(studio, 'Visualize');
    await expect.element(showing(studio)).toMatchTextContent(/^Showing Rail$/);
  });

  test('comparing Bus with Rail from Refine draws both as columns and Undo names Bus again', async () => {
    const studio = await refineColumns(rides);
    const before = await readDocument(studio);
    await expect.element(showing(studio)).toMatchTextContent(/^Showing Bus$/);
    await studio.getByRole('button', { name: compareRides, exact: true }).click();
    await expect
      .poll(() => monthBars(studio))
      .toEqual(['Feb, Bus: 140', 'Feb, Rail: 95', 'Jan, Bus: 120', 'Jan, Rail: 80']);
    await expect.element(showing(studio)).not.toBeInTheDocument();
    await expect.element(studio.getByRole('button', { name: /^Compare / })).not.toBeInTheDocument();
    const undo = studio.getByRole('button', { name: 'Undo', exact: true });
    await expect.element(undo).toHaveAccessibleDescription('Change chart type to Grouped column');
    await undo.click();
    await expect.element(showing(studio)).toMatchTextContent(/^Showing Bus$/);
    expect(await readDocument(studio)).toEqual(before);
  });

  test('with three measures Refine lets the author pick the one to compare', async () => {
    const studio = await refineColumns('Month,Bus,Rail,Ferry\nJan,120,80,7\nFeb,140,95,9');
    await expect.element(showing(studio)).toMatchTextContent(/^Showing Bus$/);
    await expect
      .element(studio.getByRole('button', { name: /^Compare .+ in / }))
      .not.toBeInTheDocument();
    await studio.getByRole('button', { name: /Compare with$/ }).click();
    const options = studio.getByRole('listbox').getByRole('option');
    await expect.element(options).toHaveLength(2);
    expect(options.elements().map((option) => option.textContent)).toEqual(['Rail', 'Ferry']);
    await options.nth(1).click();
    await expect
      .poll(() => monthBars(studio))
      .toEqual(['Feb, Bus: 140', 'Feb, Ferry: 9', 'Jan, Bus: 120', 'Jan, Ferry: 7']);
  });

  test('one measure beside a text column gets no plotted value line or comparison', async () => {
    const studio = await refineColumns('Month,Bus,Note\nJan,120,snow\nFeb,140,clear');
    await expect.poll(() => monthBars(studio)).toEqual(['Feb: 140', 'Jan: 120']);
    await expect.element(showing(studio)).not.toBeInTheDocument();
    await expect
      .element(studio.getByRole('button', { name: /^Compare |Compare with$/ }))
      .not.toBeInTheDocument();
  });

  test('hiding Rail in Data removes the comparison from Refine', async () => {
    const studio = await refineColumns(rides);
    const button = studio.getByRole('button', { name: compareRides, exact: true });
    await expect.element(button).toBeVisible();
    await goToStep(studio, 'Data');
    await columnButton(studio.getByRole('region', { name: 'Data editor' }), 'Rail').click();
    await studio.getByRole('menuitem', { name: 'Hide', exact: true }).click();
    await goToTab(studio, 'Refine');
    await expect
      .element(studio.getByRole('heading').getByRole('button', { name: /^Bars Spacing/ }))
      .toBeVisible();
    await expect.element(button).not.toBeInTheDocument();
    await expect.element(showing(studio)).not.toBeInTheDocument();
  });

  test('switching to Line removes the plotted value line and comparison', async () => {
    const studio = await refineColumns(rides);
    await expect.element(showing(studio)).toMatchTextContent(/^Showing Bus$/);
    await goToTab(studio, 'Chart type');
    await studio
      .getByRole('grid', { name: 'Lines and areas', exact: true })
      .getByRole('row', { name: 'Line', exact: true })
      .click();
    await goToTab(studio, 'Refine');
    await expect
      .element(studio.getByRole('heading').getByRole('button', { name: /^Lines / }))
      .toBeVisible();
    await expect.element(showing(studio)).not.toBeInTheDocument();
    await expect.element(studio.getByRole('button', { name: /^Compare / })).not.toBeInTheDocument();
  });

  test('confirming a comparison after another tab took over changes nothing and says why', async () => {
    const studio = await refineColumns(rides);
    await studio
      .getByRole('radiogroup', { name: 'Color by', exact: true })
      .getByText('Highlight', { exact: true })
      .click();
    await choose(studio, 'Highlighted bar', 'Feb');
    await studio.getByRole('button', { name: compareRides, exact: true }).click();
    const dialog = studio.getByRole('dialog', { name: 'Switch to Grouped column?' });
    await expect.element(dialog).toBeVisible();
    const route = parseAppRoute(location.hash);
    if (route.name !== 'chart') throw new Error('Expected an open chart.');
    await holdChartLock(route.id, true);
    await expect
      .element(studio.getByText('This chart is open in another tab.', { exact: true }))
      .toBeInTheDocument();
    await dialog.getByRole('button', { name: 'Use Grouped column', exact: true }).click();
    await expect
      .element(
        studio.getByText('This chart is open in another tab. Take over to edit here.', {
          exact: true,
        }),
      )
      .toBeVisible();
    // A highlight colors by month, so each bar also names its month as the series.
    await expect.poll(() => monthBars(studio)).toEqual(['Feb, Feb: 140', 'Jan, Jan: 120']);
  });
});

test('comparing two years draws both values by State and Undo restores the chosen Bar value', async () => {
  const studio = await renderStudio();
  await importData(studio, states);
  await goToTab(studio, 'Chart type');
  await expect.element(values(studio)).toHaveTextContent('2023');
  // Start from a replacement to prove comparison keeps the source order and Undo keeps the edit.
  await choose(studio, 'Values', '2024');
  const before = await readDocument(studio);
  const original = ['Maryland: 101.7k', 'Utah: 93.4k'];
  await expect.poll(() => stateBars(studio)).toEqual(original);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show 2024 as values');
  await studio.getByRole('button', { name: compare, exact: true }).click();
  const bars = studio.getByRole('grid', { name: 'Bars', exact: true });
  await expect
    .element(bars.getByRole('row', { selected: true }))
    .toHaveAccessibleName('Grouped bar');
  await expect.element(values(studio)).toHaveTextContent('2023, 2024');
  await expect.element(values(studio)).toHaveAccessibleDescription(help);
  await expect
    .poll(() => stateBars(studio))
    .toEqual([
      'Maryland, 2023: 98.5k',
      'Maryland, 2024: 101.7k',
      'Utah, 2023: 91.8k',
      'Utah, 2024: 93.4k',
    ]);
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Grouped bar');
  await undo.click();
  await expect.element(undo).toHaveAccessibleDescription('Show 2024 as values');
  await expect.poll(() => stateBars(studio)).toEqual(original);
  expect(await readDocument(studio)).toEqual(before);
});

test('choosing a second measure for Grouped bar keeps the selected labels and excludes other numbers', async () => {
  const studio = await renderStudio();
  await importData(studio, 'District,State,2022,2023,2024\nA,Maryland,10,12,14\nB,Utah,9,11,13');
  await goToTab(studio, 'Chart type');
  await choose(studio, 'Labels', 'State');
  await choose(studio, 'Values', '2023');
  const before = await readDocument(studio);
  await choose(studio, 'Compare with', '2024');
  await expect
    .poll(() => stateBars(studio))
    .toEqual(['Maryland, 2023: 12', 'Maryland, 2024: 14', 'Utah, 2023: 11', 'Utah, 2024: 13']);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Change chart type to Grouped bar');
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});

test('canceling a comparison keeps the highlighted bar and the original history', async () => {
  const studio = await renderStudio();
  await importData(studio, states);
  await goToTab(studio, 'Refine');
  await studio
    .getByRole('radiogroup', { name: 'Color by', exact: true })
    .getByText('Highlight', { exact: true })
    .click();
  await choose(studio, 'Highlighted bar', 'Utah');
  await goToTab(studio, 'Chart type');
  const before = await readDocument(studio);
  await studio.getByRole('button', { name: compare, exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Switch to Grouped bar?' });
  await expect
    .element(dialog.getByText('Removes the highlight on Utah.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Keep current' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Highlight Utah');
  expect(await readDocument(studio)).toEqual(before);
});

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
  const groupBy = studio.getByRole('tabpanel').getByRole('button', { name: /Group by$/ });
  await expect.element(groupBy).toHaveTextContent('None');
  await expect.element(values(studio)).toHaveAccessibleDescription(help);
  await toggleCompanies(studio, ['Microsoft', 'Amazon']);
  await expect.element(groupBy).not.toBeInTheDocument();
  const selected = ['Apple', 'Microsoft', 'Amazon'];
  await expectChecked(studio, selected);
  await goToTab(studio, 'Refine');
  await goToStep(studio, 'Data');
  await goToTab(studio, 'Chart type');
  await expect.element(values(studio)).toHaveAccessibleDescription(help);
  await expectChecked(studio, selected);
  await expectLines(studio, selected);
  await expect.element(groupBy).not.toBeInTheDocument();
  await toggleCompanies(studio, ['Microsoft', 'Amazon']);
  await expect.element(values(studio)).toHaveTextContent('Apple');
  await expect.element(groupBy).toHaveTextContent('None');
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

/** Empty selections and refused Values edits through the real app. */
describe('empty selections and refused Values edits', () => {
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
    await expect
      .element(values(studio))
      .toHaveAccessibleDescription('Choose one column. Changing it replaces the current value.');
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
    await expect.element(values(studio)).toHaveAccessibleDescription(help);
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
    const dialog = studio.getByRole('dialog', { name: 'Switch to Scatter?' });
    await expect
      .element(dialog.getByText('Removes Alphabet, Amazon and Meta from Values.', { exact: true }))
      .toBeVisible();
    await dialog.getByRole('button', { name: 'Use Scatter', exact: true }).click();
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
});

test('a Column comparison keeps the labels on the horizontal axis', async () => {
  const studio = await renderStudio();
  await importData(studio, states);
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: 'Column', exact: true })
    .click();
  await studio
    .getByRole('button', { name: 'Compare 2023 and 2024 in Grouped column', exact: true })
    .click();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Change chart type to Grouped column');
  const spec = chartOf(await readDocument(studio));
  expect(spec?.encoding.x?.field).toBe('State');
  await expect.element(values(studio)).toHaveTextContent('2023, 2024');
});
