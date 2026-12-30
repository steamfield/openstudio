/** Colors offers the controls admitted by the chart family. */

import { chartOf } from '@openstudio/core/spec-kind';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { timeSeriesTable } from '@openstudio/core/test/generate/tables-series';
import { expect, onTestFinished, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { choose, filterRows, goToTab } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';
import { chooseSample, preview, readDocument, sectionHead } from '../../../test/visualize-step';
import { Section } from '../../../ui';

/** The drawn chart, without the engine's accessible data table beside it. */
function chartImage(studio: Studio) {
  return preview(studio).getByRole('img', { name: /^Line chart showing / });
}

function categoryColors(scope: Pick<Studio, 'getByRole'>, count: number) {
  return scope.getByRole('group', { name: `Colors ${count} categories`, exact: true });
}

test.each([13, 21])('the Colors locator includes the %i-category summary', async (count) => {
  onTestFinished(cleanup);
  const view = await render(
    <Section title="Colors" meta={`${count} categories`}>
      Color rows
    </Section>,
  );
  await expect.element(categoryColors(view, count)).toBeVisible();
});

test('highlighting Amazon mutes the other series and Undo restores all custom colors', async () => {
  const studio = await renderStudio();
  const before = await readDocument(studio);
  await studio
    .getByRole('radiogroup', { name: 'Color mode', exact: true })
    .getByText('Highlight', { exact: true })
    .click();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Highlight Amazon');
  await expect
    .element(studio.getByRole('checkbox', { name: 'Highlight Amazon', exact: true }))
    .toBeChecked();
  for (const name of ['Apple', 'Microsoft', 'Alphabet', 'Meta'])
    await expect
      .element(studio.getByRole('img', { name: `${name} is muted`, exact: true }))
      .toBeVisible();
  // OpenChart 9.3 names only highlighted series at line ends; the muted ones stay unlabeled.
  await expect.element(chartImage(studio).getByText('Amazon', { exact: true })).toBeVisible();
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});
test('selected series color rows are named groups with a current state', async () => {
  const studio = await renderStudio();
  const amazon = studio.getByRole('group', { name: 'Amazon', exact: true });
  const apple = studio.getByRole('group', { name: 'Apple', exact: true });
  const endpoints = preview(studio).getByRole('list', { name: 'Endpoint labels', exact: true });
  await endpoints.getByText('Amazon', { exact: true }).click();
  await expect.element(amazon).toHaveAttribute('aria-current', 'true');
  await expect.element(apple).not.toHaveAttribute('aria-current', 'true');
  await endpoints.getByText('Apple', { exact: true }).click();
  await expect.element(apple).toHaveAttribute('aria-current', 'true');
  await expect.element(amazon).not.toHaveAttribute('aria-current', 'true');
  await studio.getByRole('button', { name: 'Clear the selection', exact: true }).click();
  await expect.element(apple).not.toHaveAttribute('aria-current', 'true');
  await expect.element(amazon).not.toHaveAttribute('aria-current', 'true');
});
test('bar highlighting names the chosen category', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await studio
    .getByRole('radiogroup', { name: 'Color by', exact: true })
    .getByText('Highlight', { exact: true })
    .click();
  await choose(studio, 'Highlighted bar', 'India');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Highlight India');
  await expect.element(sectionHead(studio, 'Colors India highlighted')).toBeVisible();
});
test('Bar color writes mark paint and Undo restores the entire document', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const before = chartOf(await readDocument(studio));
  if (!before) throw new Error('Expected bar chart');
  await studio.getByRole('textbox', { name: 'Bar color', exact: true }).fill(`#${'1b7fa3'}`);
  await studio.userEvent.keyboard('{Enter}');
  const after = await readDocument(studio);
  expect(after).toEqual({
    ...before,
    mark: {
      ...(typeof before.mark === 'object' ? before.mark : { type: before.mark }),
      fill: `#${'1b7fa3'}`,
    },
  });
  expect('encoding' in after && after.encoding.color).toBeUndefined();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription(`Use one color, #${'1b7fa3'}`);
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});
test('one-color row is absent on stacked bars and present on a bar', async () => {
  const studio = await renderStudio({ project: refineProject('stacked-bar') });
  await expect
    .element(studio.getByRole('textbox', { name: 'Bar color', exact: true }))
    .not.toBeInTheDocument();
  await chooseSample(studio, 'A clear comparison');
  await expect
    .element(studio.getByRole('textbox', { name: 'Bar color', exact: true }))
    .toBeVisible();
});
test('choosing Blues changes every series swatch and names the undo', async () => {
  const studio = await renderStudio();
  const field = studio.getByRole('textbox', { name: 'Amazon color', exact: true });
  const original = (await field.findElement()).getAttribute('value');
  await choose(studio, 'Palette', 'Blues');
  await expect.element(field).not.toHaveValue(original ?? '');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Use the Blues palette');
});
test.each([13, 21])('%i categories explain color repetition and row limits', async (count) => {
  const rows = [
    'company,revenue',
    ...Array.from({ length: count }, (_, i) => `Category ${i},${i + 1}`),
  ];
  const project = authored(
    'bar',
    (chart) => {
      chart.encoding.color = { field: 'company', type: 'nominal' };
    },
    rows.join('\n'),
  );
  const studio = await renderStudio({ project });
  await expect
    .element(
      studio.getByText('Colors repeat after 12. Consider highlighting a few.', { exact: true }),
    )
    .toBeVisible();
  const colors = categoryColors(studio, count);
  await expect.element(colors).toBeVisible();
  if (count === 21) {
    await expect
      .element(
        studio.getByText(
          'Rows for single colors stop at 20 series; this chart has 21 categories.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect
      .element(colors.getByRole('textbox', { name: /^Category \d+ color$/ }))
      .not.toBeInTheDocument();
  } else
    await expect
      .element(colors.getByRole('textbox', { name: /^Category \d+ color$/ }))
      .toHaveLength(13);
});
test('theme swatches preview a draft and commit one edit on close', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await studio.getByRole('button', { name: /^Bar color, #/ }).click();
  const palette = studio.getByRole('group', { name: 'Palette colors', exact: true });
  const swatch = palette.getByRole('button').first();
  const color = (await swatch.findElement()).getAttribute('aria-label');
  await swatch.click();
  await expect.element(swatch).toHaveAttribute('aria-pressed', 'true');
  await expect.element(undo).toBeDisabled();
  await studio.userEvent.keyboard('{Escape}');
  await expect
    .element(studio.getByRole('textbox', { name: 'Bar color', exact: true }))
    .toHaveValue(color ?? '');
  await expect.element(undo).toBeEnabled();
});

test('Refine shows an individual color, refuses Highlight and resets only that bar', async () => {
  const project = authored('bar', (chart) => {
    chart.encoding.color = {
      condition: [{ test: { field: 'company', equal: 'Acme' }, value: '#ff8800' }],
    };
  });
  const studio = await renderStudio({ project });
  const field = studio.getByRole('textbox', { name: 'Acme color', exact: true });
  await expect.element(field).toHaveValue('#ff8800');
  await studio
    .getByRole('radiogroup', { name: 'Color by' })
    .getByText('Highlight', { exact: true })
    .click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Highlight would replace individual colors. Reset them in Colors first.');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();
  await studio.getByRole('button', { name: 'Reset Acme color' }).click();
  await expect.element(sectionHead(studio, 'Colors One color')).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('Reset the Acme bar color');
  await undo.click();
  await expect.element(field).toHaveValue('#ff8800');
});

test('Refine keeps only Reset for a filtered-out individual color', async () => {
  const project = authored('bar', (chart) => {
    chart.encoding.color = {
      condition: [{ test: { field: 'company', equal: 'Acme' }, value: '#ff8800' }],
    };
  });
  const studio = await renderStudio({ project });
  const row = studio.getByRole('group', { name: 'Acme', exact: true });
  const field = row.getByRole('textbox', { name: 'Acme color', exact: true });
  await field.fill('#123456');
  await studio.userEvent.keyboard('{Enter}');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Set the Acme bar color to #123456');

  // Only the saved color still names Acme after the filter.
  await filterRows(studio, [{ column: 'company', op: 'equals', value: 'Beta' }]);
  await expect.element(undo).toHaveAccessibleDescription('Filter rows: company = Beta');
  await goToTab(studio, 'Refine');
  await expect.element(sectionHead(studio, 'Colors Individual colors')).toBeVisible();
  await expect.element(row.getByText('Acme', { exact: true })).toBeVisible();
  await expect.element(field).not.toBeInTheDocument();
  await expect.element(row.getByRole('button')).toHaveAccessibleName('Reset Acme color');
  await row.getByRole('button', { name: 'Reset Acme color' }).click();
  await expect.element(undo).toHaveAccessibleDescription('Reset the Acme bar color');
  await expect.element(sectionHead(studio, 'Colors One color')).toBeVisible();
  await expect.element(row).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Bar color', exact: true }))
    .toHaveValue('#005f9a');
});

test('repainting the first individual swatch leaves the base color alone', async () => {
  const project = authored('bar', (chart) => {
    chart.encoding.color = {
      condition: [{ test: { field: 'company', equal: 'Acme' }, value: '#ff8800' }],
    };
  });
  const studio = await renderStudio({ project });
  const field = studio.getByRole('textbox', { name: 'Acme color', exact: true });
  const base = studio.getByRole('textbox', { name: 'Bar color', exact: true });
  await expect.element(sectionHead(studio, 'Colors Individual colors')).toBeVisible();
  await expect.element(base).toHaveValue('#005f9a');
  await field.fill('#123456');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Set the Acme bar color to #123456');
  await expect.element(field).toHaveValue('#123456');
  await expect.element(base).toHaveValue('#005f9a');
  await expect.element(sectionHead(studio, 'Colors Individual colors')).toBeVisible();
});

test('long highlight names leave room for swatches and the contrast warning', async () => {
  const name = 'Wholesale partners in Europe and North America';
  const studio = await renderStudio({
    project: chartProject('line', {
      table: timeSeriesTable({ entityNames: ['Online', name] }),
      refine: 0,
    }),
  });
  const edge = studio.getByRole('separator', { name: 'Resize inspector' });
  (await edge.findElement()).focus();
  await studio.userEvent.keyboard('{Home}');
  const panel = studio.getByRole('tabpanel', { name: 'Refine' });
  const mode = panel.getByRole('radiogroup', { name: 'Color mode' });
  await mode.getByText('Highlight', { exact: true }).click();
  const input = panel.getByRole('textbox', { name: 'Online color' });
  await input.fill('#ff8800');
  await studio.userEvent.keyboard('{Enter}');
  const warning = panel.getByText('Low contrast');
  await expect.element(warning).toBeVisible();
  const bounds = panel.element().getBoundingClientRect();
  for (const control of [
    mode,
    warning,
    panel.getByRole('img', { name: `${name} is muted` }),
    input,
  ]) {
    const rect = control.element().getBoundingClientRect();
    expect(rect.right).toBeLessThanOrEqual(bounds.right);
  }
  const label = panel.getByRole('group', { name: /^Colors/ }).getByText(name, { exact: true });
  await expect.element(label).toHaveAttribute('title', name);
  expect(label.element().scrollWidth).toBeGreaterThan(label.element().clientWidth);
});
