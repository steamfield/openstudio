import { stockPerformance } from '@openstudio/core/samples/data/index';
import { csvParseRows } from 'd3-dsv';
import { expect, onTestFinished, test, vi } from 'vitest';
import { goToTab, importData } from '../../test/data-step';
import { editCell } from '../../test/grid';
import { typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';

test.each([500, 700])('Publish reports only points outside range maximum %i', async (maximum) => {
  const studio = await renderStudio();
  await typeNumber(studio, 'Range maximum', String(maximum));
  await step(studio, /^Publish(, \d+ checks?)?$/).click();
  const row = checks(studio).getByText('3 points fall outside the Y axis.', { exact: true });
  if (maximum === 500) {
    await expect.element(row).toBeVisible();
    await expect
      .element(checks(studio).getByText('Data · At 768 px', { exact: true }))
      .toBeVisible();
    await expect
      .element(studio.getByRole('button', { name: 'Checks 1 open', exact: true }))
      .toBeVisible();
  } else await expect.element(row).not.toBeInTheDocument();
});

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const TABLE_COLUMNS = ['ticker', 'name', 'sector', 'price', 'ytdChange', 'trend'] as const;

function step(studio: Studio, name: string | RegExp) {
  return studio.getByRole('navigation', { name: 'Steps' }).getByRole('link', { name, exact: true });
}

function checks(studio: Studio) {
  return studio.getByRole('region', { name: 'Checks', exact: true });
}

function formats(studio: Studio) {
  return studio.getByRole('radiogroup', { name: 'Format', exact: true });
}

async function publishTable(studio: Studio) {
  await step(studio, 'Data').click();
  await studio.getByRole('button', { name: 'The details matter', exact: true }).click();
  await step(studio, /^Publish(, \d+ checks?)?$/).click();
}

test('the Publish deep link opens Checks with PNG selected for a chart', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await expect
    .element(step(studio, /^Publish(, \d+ checks?)?$/))
    .toHaveAttribute('aria-current', 'step');
  await expect.element(checks(studio).getByRole('heading', { name: /^Checks/ })).toBeVisible();
  await expect
    .element(formats(studio).getByRole('radio', { name: 'PNG', exact: true }))
    .toBeChecked();
});

test('the Publish link and checks agree after resizing the edited chart from Desktop to Phone', async () => {
  const studio = await renderStudio();
  const publish = step(studio, /^Publish(, \d+ checks?)?$/);
  await expect.element(publish).toHaveAccessibleName('Publish');
  const widths = studio.getByRole('radiogroup', { name: 'Preview width' });

  await step(studio, 'Data').click();
  await editCell(studio, 'revenue', 1, '');
  await publish.click();

  const paper = await studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .findElement();
  const missingRevenue = checks(studio)
    .getByRole('listitem')
    .filter({ hasText: /^1 observations have no revenue\./ });
  for (const name of ['Desktop', 'Phone']) {
    await widths.getByText(name, { exact: true }).click();
    await expect.element(widths.getByRole('radio', { name, exact: true })).toBeChecked();
    if (name === 'Phone') await expect.poll(() => paper.clientWidth).toBe(320);
    const context = `warning · author · At ${paper.clientWidth} px`;
    await expect.element(missingRevenue.getByText(context, { exact: true })).toBeVisible();
    await expect.element(checks(studio).getByText('1 open', { exact: true })).toBeVisible();
    await expect.element(publish).toHaveAccessibleName('Publish, 1 check');
  }
});

test('table checks explain the review scope and count zero open checks', async () => {
  const studio = await renderStudio();
  await publishTable(studio);
  await expect.element(checks(studio).getByText('0 open', { exact: true })).toBeVisible();
  const item = checks(studio).getByRole('listitem');
  await expect.element(item).toBeVisible();
  await expect.element(item.getByText(/^Geometry review currently covers/)).toBeVisible();
  await expect.element(item.getByText(/^Needs context · default · At \d+ px$/)).toBeVisible();
});

test('charts offer PNG, SVG and JPG while tables disable JPG', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const radios = formats(studio).getByRole('radio');
  await expect.element(radios).toHaveLength(3);
  for (const name of ['PNG', 'SVG', 'JPG'])
    await expect.element(formats(studio).getByRole('radio', { name, exact: true })).toBeVisible();

  await formats(studio).getByText('JPG', { exact: true }).click();
  await studio
    .getByRole('radiogroup', { name: 'Size', exact: true })
    .getByText('Social card', { exact: true })
    .click();
  await expect
    .element(formats(studio).getByRole('radio', { name: 'JPG', exact: true }))
    .toBeChecked();
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Size', exact: true })
        .getByRole('radio', { name: 'Social card', exact: true }),
    )
    .toBeChecked();
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Table', exact: true })
    .click();
  await step(studio, /^Publish(, \d+ checks?)?$/).click();
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Size', exact: true })
        .getByRole('radio', { name: 'Chart size', exact: true }),
    )
    .toBeChecked();
  await expect.element(radios).toHaveLength(3);
  await expect.element(radios.nth(0)).toHaveAccessibleName('PNG');
  await expect.element(radios.nth(1)).toHaveAccessibleName('SVG');
  await expect.element(radios.nth(2)).toHaveAccessibleName('JPG');
  await expect.element(radios.nth(2)).toBeDisabled();
  await expect
    .element(formats(studio).getByRole('radio', { name: 'PNG', exact: true }))
    .toBeChecked();
});

test('table CSV export hands every column and row to the browser', async () => {
  const studio = await renderStudio();
  await publishTable(studio);
  const files: { name: string; text: Promise<string> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, text: fetch(this.href).then((response) => response.text()) });
  });
  onTestFinished(() => {
    click.mockRestore();
  });
  const exportButton = studio.getByRole('button', { name: 'Download data', exact: true });
  await expect.element(exportButton).toBeEnabled();
  await exportButton.click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('Your CSV export is ready.', { exact: true }),
    )
    .toBeVisible();
  expect(files.map(({ name }) => name)).toEqual(['a-closer-look-at-company-performance.csv']);
  const [header, ...rows] = csvParseRows(await files[0].text);
  expect(header, 'CSV header').toEqual(TABLE_COLUMNS);
  expect(rows, 'CSV rows').toEqual(
    stockPerformance.data.map((row) => TABLE_COLUMNS.map((column) => String(row[column]))),
  );
});

for (const slices of [14, 6]) {
  test(`Publish ${slices === 14 ? 'lists “14 series compete for color…” for a 14-slice pie' : 'does not flag six pie slices as competing for color'}`, async () => {
    const studio = await renderStudio();
    const rows = Array.from({ length: slices }, (_, index) => `Category ${index + 1},${index + 1}`);
    await importData(studio, `Category,Value\n${rows.join('\n')}`);
    await goToTab(studio, 'Chart type');
    await studio
      .getByRole('grid', { name: 'Parts of a whole', exact: true })
      .getByRole('row', { name: 'Pie', exact: true })
      .click();
    await expect
      .element(
        studio
          .getByRole('grid', { name: 'Parts of a whole', exact: true })
          .getByRole('row', { name: 'Pie', exact: true }),
      )
      .toHaveAttribute('aria-selected', 'true');
    await step(studio, /^Publish(, \d+ checks?)?$/).click();
    const crowded = checks(studio).getByText(/^\d+ series compete for color\./);
    const checkRows = checks(studio).getByRole('listitem');
    const advice = 'Alt text is automatic. Write one in Annotate.';
    if (slices === 14) {
      await expect
        .element(crowded)
        .toHaveTextContent(
          '14 series compete for color. Highlight an authored focus or use small multiples.',
        );
      await expect.element(checkRows).toHaveLength(2);
      await expect
        .element(
          checkRows
            .nth(0)
            .getByText(
              '14 series compete for color. Highlight an authored focus or use small multiples.',
              { exact: true },
            ),
        )
        .toBeVisible();
      await expect.element(checkRows.nth(1).getByText(advice, { exact: true })).toBeVisible();
      await expect.element(checks(studio).getByText('1 open', { exact: true })).toBeVisible();
      await expect.element(step(studio, /^Publish/)).toHaveAccessibleName('Publish, 1 check');
    } else {
      await expect.element(crowded).not.toBeInTheDocument();
      await expect.element(checkRows).toHaveLength(1);
      await expect.element(checkRows.nth(0).getByText(advice, { exact: true })).toBeVisible();
      await expect.element(checks(studio).getByText('0 open', { exact: true })).toBeVisible();
      await expect.element(step(studio, /^Publish/)).toHaveAccessibleName('Publish');
    }
  });
}
