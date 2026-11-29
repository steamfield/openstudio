import { csvParseRows } from 'd3-dsv';
import { expect, onTestFinished, test, vi } from 'vitest';
import { stockPerformance } from '../../samples/data';
import { editCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const LAYOUTS = [
  { name: 'desktop', viewport: undefined },
  { name: 'phone', viewport: { width: 390, height: 844 } },
];
const TABLE_COLUMNS = ['ticker', 'name', 'sector', 'price', 'ytdChange', 'trend'] as const;

function step(studio: Studio, name: string | RegExp) {
  return studio.getByRole('navigation', { name: 'Steps' }).getByRole('link', { name, exact: true });
}

function checks(studio: Studio) {
  return studio.getByRole('region', { name: 'Checks', exact: true });
}

function formats(studio: Studio) {
  return studio.getByRole('radiogroup', { name: 'Export format', exact: true });
}

async function publishTable(studio: Studio) {
  await step(studio, 'Data').click();
  await studio.getByRole('button', { name: 'The details matter', exact: true }).click();
  await step(studio, /^Publish(, \d+ checks?)?$/).click();
}

async function openPublishSheet(studio: Studio) {
  const handle = studio.getByRole('button', { name: 'Editor panel, Publish', exact: true });
  await expect.element(handle).toHaveAttribute('aria-expanded', 'false');
  await handle.click();
  await expect.element(handle).toHaveAttribute('aria-expanded', 'true');
}

test('the Publish deep link opens Checks with SVG selected for a chart', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await expect
    .element(step(studio, /^Publish(, \d+ checks?)?$/))
    .toHaveAttribute('aria-current', 'step');
  await expect.element(checks(studio).getByRole('heading', { name: /^Checks/ })).toBeVisible();
  await expect
    .element(formats(studio).getByRole('radio', { name: 'SVG', exact: true }))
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

test.each(
  LAYOUTS,
)('table checks on $name explain the review scope and count zero open checks', async ({
  viewport,
}) => {
  const studio = await renderStudio({ viewport });
  await publishTable(studio);
  if (viewport) await openPublishSheet(studio);
  await expect.element(checks(studio).getByText('0 open', { exact: true })).toBeVisible();
  const item = checks(studio).getByRole('listitem');
  await expect.element(item).toBeVisible();
  await expect.element(item.getByText(/^Geometry review currently covers/)).toBeVisible();
  await expect.element(item.getByText(/^Needs context · default · At \d+ px$/)).toBeVisible();
});

test.each(
  LAYOUTS,
)('on $name, charts offer SVG, PNG and CSV while tables offer PNG and CSV', async ({
  viewport,
}) => {
  const studio = await renderStudio({ hash: '#/publish', viewport });
  if (viewport) await openPublishSheet(studio);
  const radios = formats(studio).getByRole('radio');
  await expect.element(radios).toHaveLength(3);
  for (const name of ['SVG', 'PNG', 'CSV'])
    await expect.element(formats(studio).getByRole('radio', { name, exact: true })).toBeVisible();

  // The sample opens as its own chart, so the phone sheet starts closed again.
  await publishTable(studio);
  if (viewport) await openPublishSheet(studio);
  // The chart had SVG chosen, which a table cannot export, so PNG is chosen.
  await expect.element(radios).toHaveLength(2);
  await expect.element(radios.nth(0)).toHaveAccessibleName('PNG');
  await expect.element(radios.nth(1)).toHaveAccessibleName('CSV');
  await expect
    .element(formats(studio).getByRole('radio', { name: 'PNG', exact: true }))
    .toBeChecked();
});

test.each(LAYOUTS)('table CSV export on $name hands every column and row to the browser', async ({
  viewport,
}) => {
  const studio = await renderStudio({ viewport });
  await publishTable(studio);
  if (viewport) await openPublishSheet(studio);
  const files: { name: string; text: Promise<string> }[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, text: fetch(this.href).then((response) => response.text()) });
  });
  onTestFinished(() => {
    click.mockRestore();
  });
  await formats(studio).getByText('CSV', { exact: true }).click();
  await expect
    .element(formats(studio).getByRole('radio', { name: 'CSV', exact: true }))
    .toBeChecked();
  const exportButton = studio
    .getByRole('group', { name: 'Export', exact: true })
    .getByRole('button', { name: 'Export', exact: true });
  await expect.element(exportButton).toBeEnabled();
  await exportButton.click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText('Your CSV export is ready.', { exact: true }),
    )
    .toBeVisible();
  expect(files.map(({ name }) => name)).toEqual(['openchart.csv']);
  const [header, ...rows] = csvParseRows(await files[0].text);
  expect(header, 'CSV header').toEqual(TABLE_COLUMNS);
  expect(rows, 'CSV rows').toEqual(
    stockPerformance.data.map((row) => TABLE_COLUMNS.map((column) => String(row[column]))),
  );
});
