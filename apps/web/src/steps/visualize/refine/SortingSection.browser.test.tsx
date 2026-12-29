/** Sorting rewrites the document and the complete accessible order list together. */

import { newProject } from '@openstudio/core/project';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { rankingTable } from '@openstudio/core/test/generate/tables-series';
import { describe, expect, onTestFinished, test } from 'vitest';
import { emulateReducedMotion } from '../../../test/reduced-motion';
import { expectUndo, pressChoice, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, type Studio, sectionHead } from '../../../test/visualize-step';

const dataOrder = [
  'India',
  'China',
  'United States',
  'Indonesia',
  'Pakistan',
  'Nigeria',
  'Brazil',
  'Bangladesh',
  'Russia',
  'Ethiopia',
];
const nameOrder = [
  'Bangladesh',
  'Brazil',
  'China',
  'Ethiopia',
  'India',
  'Indonesia',
  'Nigeria',
  'Pakistan',
  'Russia',
  'United States',
];

async function expectRows(studio: Studio, names: string[], label = 'Bar order, top first') {
  const rows = studio.getByRole('grid', { name: label, exact: true }).getByRole('row');
  await expect.element(rows).toHaveLength(names.length);
  for (const [index, name] of names.entries())
    await expect.element(rows.nth(index)).toHaveAccessibleName(name);
}
async function expectSort(
  studio: Studio,
  sort: string | string[] | null,
  meta: string,
  label: string,
  rows: string[],
) {
  expect((await readChartDocument(studio)).encoding.y?.sort).toEqual(sort);
  await expectUndo(studio, label);
  await expect.element(sectionHead(studio, `Sorting ${meta}`)).toBeVisible();
  await expectRows(studio, rows);
}

function drawnBars(studio: Studio) {
  // Marks have no accessible names; inspect their SVG geometry after choosing the named sample.
  return Array.from(
    preview(studio).query()?.querySelectorAll<SVGGraphicsElement>('[data-mark="bar"]') ?? [],
  );
}

function topBar(studio: Studio): string | null {
  const bars = drawnBars(studio).sort(
    (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
  );
  return bars[0]?.getAttribute('data-country') ?? null;
}

test('Name, Value and Reverse each rewrite the full order', async () => {
  // One chain on purpose: each Reverse acts on the sort before it, and each switch checks that
  // the reversed state the step before left is cleared (Value reversed to Name, Name reversed to Data).
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await expect.element(sectionHead(studio, 'Sorting Data order')).toBeVisible();
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Bar order', exact: true })
        .getByRole('radio', { name: 'Data', exact: true }),
    )
    .toBeChecked();
  await expectRows(studio, dataOrder);
  const reverse = studio.getByRole('checkbox', { name: 'Reverse the order', exact: true });
  await expect.element(reverse).not.toBeInTheDocument();
  await pressChoice(studio, 'Bar order', 'Name');
  await expectSort(studio, 'ascending', 'Name, A to Z', 'Sort the bars by name, A to Z', nameOrder);
  await expect.element(reverse).not.toBeChecked();
  await pressChoice(studio, 'Bar order', 'Value');
  await expectSort(
    studio,
    '-x',
    'Value, descending',
    'Sort the bars by value, largest first',
    dataOrder,
  );
  await expect.element(reverse).not.toBeChecked();
  await studio
    .getByRole('group', { name: 'Sorting Value, descending', exact: true })
    .getByText('Reverse the order', { exact: true })
    .click();
  await expect.element(reverse).toBeChecked();
  await expectSort(
    studio,
    'x',
    'Value, ascending',
    'Sort the bars by value, smallest first',
    [...dataOrder].reverse(),
  );
  await pressChoice(studio, 'Bar order', 'Name');
  await expect.element(reverse).not.toBeChecked();
  await studio
    .getByRole('group', { name: 'Sorting Name, A to Z', exact: true })
    .getByText('Reverse the order', { exact: true })
    .click();
  await expect.element(reverse).toBeChecked();
  await expectSort(
    studio,
    'descending',
    'Name, Z to A',
    'Sort the bars by name, Z to A',
    [...nameOrder].reverse(),
  );
  await pressChoice(studio, 'Bar order', 'Data');
  await expectSort(studio, null, 'Data order', 'Use data order for the bars', dataOrder);
  await expect.element(reverse).not.toBeInTheDocument();
});
test('Keyboard reorder writes a hand-set order', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await pressChoice(studio, 'Bar order', 'Name');
  await expectRows(studio, nameOrder);
  (await studio.getByRole('button', { name: 'Move China', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
  // React Aria starts on the gap after the row; two steps reach the preceding row's gap.
  await studio.userEvent.keyboard('{ArrowUp}{ArrowUp}');
  await studio.userEvent.keyboard('{Enter}');
  const order = ['Bangladesh', 'China', 'Brazil', ...nameOrder.slice(3)];
  await expectSort(studio, order, 'By hand', 'Put the bars in a hand-set order', order);
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Bar order', exact: true })
        .getByRole('radio', { name: 'By hand', exact: true }),
    )
    .toBeChecked();
  await expect
    .element(studio.getByRole('checkbox', { name: 'Reverse the order', exact: true }))
    .not.toBeInTheDocument();
});
test('By hand keeps the order on screen', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await pressChoice(studio, 'Bar order', 'Value');
  await studio
    .getByRole('group', { name: 'Sorting Value, descending', exact: true })
    .getByText('Reverse the order', { exact: true })
    .click();
  const order = [...dataOrder].reverse();
  await expectRows(studio, order);
  await pressChoice(studio, 'Bar order', 'By hand');
  await expectSort(studio, order, 'By hand', 'Put the bars in a hand-set order', order);
});
test('Columns read left first', async () => {
  const studio = await renderStudio({ project: refineProject('column') });
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Column order', exact: true }))
    .toBeVisible();
  await expectRows(studio, ['Acme', 'Beta', 'Core'], 'Column order, left first');
  await pressChoice(studio, 'Column order', 'Value');
  expect((await readChartDocument(studio)).encoding.x?.sort).toBe('-y');
  await expectRows(studio, ['Core', 'Beta', 'Acme'], 'Column order, left first');
  await expectUndo(studio, 'Sort the columns by value, largest first');
});
test('Other types say Category order', async () => {
  const studio = await renderStudio({ project: refineProject('dot') });
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Category order', exact: true }))
    .toBeVisible();
  await expectRows(studio, ['Acme', 'Beta', 'Core'], 'Category order, top first');
  await pressChoice(studio, 'Category order', 'Name');
  await expectUndo(studio, 'Sort the categories by name, A to Z');
});
test('A fixed domain cannot be sorted', async () => {
  const project = authored('bar', (chart) => {
    chart.encoding.y!.scale = { domain: ['Core', 'Acme', 'Beta'] };
  });
  const studio = await renderStudio({ project });
  await expect
    .element(
      studio.getByText(
        'This axis lists its categories in a fixed order, so sorting cannot change it.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const order = studio.getByRole('radiogroup', { name: 'Bar order', exact: true });
  await expect.element(order).toHaveAttribute('aria-disabled', 'true');
  await expect.element(order.getByRole('radio')).toHaveLength(4);
  for (const option of ['Data', 'Value', 'Name', 'By hand'])
    await expect.element(order.getByRole('radio', { name: option, exact: true })).toBeDisabled();
  await expectRows(studio, ['Core', 'Acme', 'Beta']);
  for (const name of ['Core', 'Acme', 'Beta'])
    await expect
      .element(studio.getByRole('button', { name: `Move ${name}`, exact: true }))
      .toBeDisabled();
});

/** Sorting lists only categories that the chart can draw. */
describe('sorting lists only categories the chart can draw', () => {
  test('Value sort draws the largest bar at the top', async () => {
    const studio = await renderStudio();
    await chooseSample(studio, 'A clear comparison');
    await pressChoice(studio, 'Bar order', 'Name');
    await expect.poll(() => drawnBars(studio).length).toBe(10);
    await expect.poll(() => topBar(studio)).not.toBe('India');
    await pressChoice(studio, 'Bar order', 'Value');
    await expect.poll(() => topBar(studio)).toBe('India');
  });

  test('The first listed bar is drawn on top', async () => {
    const studio = await renderStudio();
    onTestFinished(async () => {
      await studio.userEvent.keyboard('{Escape}');
    });
    await chooseSample(studio, 'A clear comparison');
    await expect.poll(() => drawnBars(studio).length).toBe(10);
    expect(topBar(studio)).not.toContain('Bangladesh');
    const list = studio.getByRole('grid', { name: 'Bar order, top first', exact: true });
    await list.getByRole('row', { name: 'Bangladesh', exact: true }).click();
    const handle = list.getByRole('button', { name: 'Move Bangladesh', exact: true });
    (await handle.findElement()).focus();
    await expect.element(handle).toHaveFocus();
    await studio.userEvent.keyboard('{Enter}');
    await expect
      .element(handle)
      .toHaveAccessibleDescription('Dragging. Press Enter to cancel drag.');
    await studio.userEvent.keyboard('{Home}');
    await expect
      .element(list.getByRole('button', { name: 'Insert before India', exact: true }))
      .toHaveFocus();
    await studio.userEvent.keyboard('{Enter}');
    await expect
      .element(
        studio
          .getByRole('grid', { name: 'Bar order, top first', exact: true })
          .getByRole('row')
          .first(),
      )
      .toHaveAccessibleName('Bangladesh');
    await expect.poll(() => topBar(studio)).toContain('Bangladesh');
  });

  test('missing categories do not add a blank row or prevent a manual order', async () => {
    // Missing and absent category keys are authored input under test; the chooser refuses repeated missing labels.
    const studio = await renderStudio({
      project: newProject({
        mark: 'bar',
        data: [
          { category: 'A', value: 4 },
          { category: null, value: 8 },
          { value: 3 },
          { category: 'B', value: 10 },
        ],
        encoding: {
          x: { field: 'value', type: 'quantitative' },
          y: { field: 'category', type: 'nominal' },
        },
      }),
    });
    const rows = studio
      .getByRole('grid', { name: 'Bar order, top first', exact: true })
      .getByRole('row');
    await expect.element(rows).toHaveLength(2);
    await expect.element(rows.nth(0)).toHaveAccessibleName('A');
    await expect.element(rows.nth(1)).toHaveAccessibleName('B');
    await pressChoice(studio, 'Bar order', 'By hand');
    expect((await readChartDocument(studio)).encoding.y?.sort).toEqual(['A', 'B']);
    await expectUndo(studio, 'Put the bars in a hand-set order');
    await expect.element(rows).toHaveLength(2);
    await expect.element(rows.nth(0)).toHaveAccessibleName('A');
    await expect.element(rows.nth(1)).toHaveAccessibleName('B');
  });
});

/** Both cases use the same large chart, but mounting visibility and keyboard movement are
 * separate behaviors. Each mounts the large order list once instead of doing both in one budget. */
function largeComparison() {
  // Use letter codes and a bounded rate. Thousands of distinct numeric labels force a
  // separate SVG text layout per number before the browser can handle a sorting gesture.
  const names = Array.from({ length: 1200 }, (_, index) => {
    const code = String.fromCharCode(
      65 + Math.floor(index / 676),
      65 + (Math.floor(index / 26) % 26),
      65 + (index % 26),
    );
    return `District ${code}`;
  });
  return {
    names,
    project: chartProject('bar', {
      table: rankingTable({ entityNames: names, order: 'unsorted', measure: 'unemployment' }),
      refine: 0,
    }),
  };
}

test('a hidden Refine tab leaves no order rows mounted and restores them when selected', async () => {
  const { names, project } = largeComparison();
  const studio = await renderStudio({ project, hash: '#/visualize/chart-type' });
  // Include hidden roles: the old forced mount renders all 1,200 rows even on this initial tab.
  const hiddenOrder = studio.getByRole('grid', {
    name: 'Bar order, top first',
    exact: true,
    includeHidden: true,
  });
  await expect.element(hiddenOrder).not.toBeInTheDocument();
  await studio.getByRole('row', { name: 'Choropleth map', exact: true }).click();
  const dialog = studio.getByRole('dialog', {
    name: 'Choose a geography for the map',
    exact: true,
  });
  await expect.element(dialog).toBeVisible();
  await expect.element(hiddenOrder).not.toBeInTheDocument();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  const rows = studio
    .getByRole('grid', { name: 'Bar order, top first', exact: true })
    .getByRole('row');
  await expect.poll(() => rows.elements().map((row) => row.textContent)).toEqual(names);
});

test('a large order list keeps keyboard reordering and focus on the moved row', async () => {
  await emulateReducedMotion();
  const { names, project } = largeComparison();
  const studio = await renderStudio({ project });
  const list = studio.getByRole('grid', { name: 'Bar order, top first', exact: true });
  const rows = list.getByRole('row');
  await expect.poll(() => rows.elements().map((row) => row.textContent)).toEqual(names);
  await studio.getByRole('tab', { name: 'Refine', exact: true }).click();
  const row = list.getByRole('row', { name: 'District AAB', exact: true });
  (await row.findElement()).focus();
  await expect.element(row).toHaveFocus();
  const handle = list.getByRole('button', { name: 'Move District AAB', exact: true });
  (await handle.findElement()).focus();
  await expect.element(handle).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(handle).toHaveAccessibleDescription('Dragging. Press Enter to cancel drag.');
  // As in the smaller keyboard case, the gap after the row takes two steps to move it up.
  await studio.userEvent.keyboard('{ArrowUp}');
  await studio.userEvent.keyboard('{ArrowUp}');
  await expect
    .element(list.getByRole('button', { name: 'Insert before District AAA', exact: true }))
    .toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  const order = [names[1], names[0], ...names.slice(2)];
  await expect.poll(() => rows.elements().map((row) => row.textContent)).toEqual(order);
  await expectUndo(studio, 'Put the bars in a hand-set order');
  await expect.element(list.getByRole('row', { name: 'District AAB', exact: true })).toHaveFocus();
});
